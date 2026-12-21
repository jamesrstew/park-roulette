import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { SITE_URL as SITE } from "@/lib/site";
import type { NewsDeps, NewsPage } from "./bend-news";
import type { LayoutProblem } from "./layout-check";
import type { PostSpec } from "./model";

/**
 * Bend family news against a real (local) Postgres: the hand-in, the
 * switch, the Monday re-check (story, then backups), the missing-post
 * alerts, and the whole publisher path (gate, redraw, container, publish,
 * Facebook, the Story echo: one frame per slide). Opt-in: set TEST_DATABASE_URL.
 * Pages, rendering, Blob and Meta are stubs.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

type Sent = { key: string; subject: string; text: string; priority?: boolean };
const alerts: Sent[] = [];
/** Resend is down: every priority send fails (and nothing is recorded). */
let sendsFail = false;
vi.mock("@/lib/alerts", () => ({
  alertLater: (a: Sent) => alerts.push(a),
  sendAlert: async (a: Sent) => {
    if (sendsFail) return "failed";
    alerts.push(a);
    return "sent";
  },
}));
let renders = 0;
/** Runs while a hand-in's slides are drawn (a veto landing mid-hand-in). */
let onRender: (() => Promise<unknown>) | null = null;
/** What the stub layout check finds on a post (a test sets it). */
let layoutNext: (spec: { slides: unknown[] }) => LayoutProblem[] = () => [];
vi.mock("./render", () => {
  const R = {
    renderPost: async (spec: { slides: unknown[] }) => {
      renders++;
      if (onRender) {
        const f = onRender;
        onRender = null;
        await f();
      }
      return spec.slides.map((_, i) => ({
        bytes: Buffer.from(String(i)),
        file: {
          sha: `${renders % 10}${i}`.repeat(32),
          ext: "jpg",
          role: "slide",
          width: 1080,
          height: 1350,
          alt: `slide ${i + 1}`,
        },
      }));
    },
    storeMedia: async (files: { file: unknown }[]) => files.map((f) => f.file),
    photosFor: async () => [],
  };
  return {
    ...R,
    // The layout check: what a test sets in layoutNext (else clean).
    renderChecked: async (spec: { slides: unknown[] }) => ({
      files: await R.renderPost(spec),
      problems: layoutNext(spec),
    }),
  };
});
const echoes: number[] = [];
vi.mock("./echo-render", () => ({
  renderFrame: async (_slides: unknown[], i: number) => {
    echoes.push(i);
    return {
      bytes: Buffer.from("frame"),
      file: { sha: `${i}e`.repeat(32), ext: "jpg", width: 1080, height: 1920 },
    };
  },
  storeFrame: async (r: { file: unknown }) => r.file,
}));
vi.mock("@vercel/blob", () => ({
  get: async () => ({ stream: new Blob(["jpeg"]).stream(), blob: { size: 4 } }),
  put: async () => ({}),
}));

const BASE = "https://www.bendparksandrec.org/";
let pages: Record<string, string> = {};
const fetchStub = async (url: string): Promise<NewsPage> =>
  pages[url] != null
    ? { status: 200, main: pages[url], title: "News" }
    : { status: 404, main: "", title: "" };
const PARKS = [
  "Harmon Park",
  "Juniper Park",
  "Pine Nursery Park",
  "Big Sky Park",
];
const quote = (n: number) =>
  `The playground at ${PARKS[n]} will be closed for path work through Dec. 18, 2026.`;
const story = (n: number) => ({
  topic: "closure",
  town: "Bend",
  headline: `${PARKS[n]} playground closes for work`,
  what: "The playground is closed while crews fix the paths.",
  details: [
    {
      title: "What to know",
      points: ["Crews fix the paths, and it opens again after Dec 18"],
    },
  ],
  when: { kind: "until", to: "2026-12-18" },
  source: { url: `${BASE}news-${n}/`, quotes: [quote(n)] },
});

const draft = (backups = 2) => ({
  type: "bend_news",
  week_of: "2026-12-07",
  story: story(0),
  backups: Array.from({ length: backups }, (_, i) => story(i + 1)),
});

const deps = (): NewsDeps => ({
  fetch: fetchStub,
  venues: [],
  recent: [],
  tips: [],
  issueUrls: new Set(),
  eventUrls: new Set(),
});

/** Sunday afternoon before the Monday slot. */
const SUNDAY = new Date("2026-12-06T22:00:00Z");
/** Monday 7:05 am Pacific: the run that makes the container. */
const MONDAY = new Date("2026-12-07T15:05:00Z");

/** Meta's stand-in: every call recorded, every answer a fresh id. */
const calls: { method: string; path: string; body: URLSearchParams }[] = [];
const meta = async (u: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(u));
  const path = url.pathname.replace(/^\/v\d+\.\d+\//, "");
  calls.push({
    method: init?.method ?? "GET",
    path,
    body: new URLSearchParams(String(init?.body ?? "")),
  });
  if (path.endsWith("/content_publishing_limit"))
    return Response.json({ data: [{ quota_usage: 1 }] });
  if (url.searchParams.get("fields")?.includes("status_code"))
    return Response.json({ status_code: "FINISHED" });
  return Response.json({ id: `ID${calls.length}` });
};

describe.skipIf(!local)("Bend family news, against Postgres", () => {
  let news: typeof import("./bend-news-store");
  let settings: typeof import("./settings");
  let store: typeof import("./store");
  let q: (s: string) => Promise<Record<string, unknown>[]>;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    news = await import("./bend-news-store");
    settings = await import("./settings");
    store = await import("./store");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) =>
      db.execute(sql.raw(s)) as unknown as Promise<Record<string, unknown>[]>;
  });
  beforeEach(async () => {
    await q("truncate social_posts restart identity cascade");
    await q("delete from alert_log where key like 'bend_news:%'");
    layoutNext = () => [];
    await q(
      "update news_settings set social_lock_until = null, social_lock_owner = null",
    );
    await settings.setBendNewsOn(true);
    await settings.setSocialSettings({ enabled: true, dryRun: true });
    alerts.length = 0;
    calls.length = 0;
    echoes.length = 0;
    pages = Object.fromEntries(
      [0, 1, 2, 3].map((n) => [
        `${BASE}news-${n}/`,
        `Park news for families. ${quote(n)} More text about the park.`,
      ]),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SOCIAL_FACEBOOK;
    delete process.env.FB_PAGE_ID;
  });

  it("plans Monday's slot until hand-ins close, then the next one", () => {
    expect(news.newsWeek(SUNDAY)).toBe("2026-12-07");
    expect(news.newsWeek(MONDAY)).toBe("2026-12-14");
  });

  it("queues a good hand-in, and refuses one off, late, or for a later Monday", async () => {
    const r = await news.handleNewsDraft(draft(), SUNDAY, {
      store: true,
      deps: deps(),
    });
    expect(r.status).toBe(200);
    const [row] = await q(
      "select kind, slot_date::text as d, status, origin, caption, spec from social_posts",
    );
    expect(row).toMatchObject({
      kind: "bend_news",
      d: "2026-12-07",
      status: "queued",
      origin: "writer",
    });
    expect(String(row.caption)).toMatch(
      /^Bend: Harmon Park playground closes for work through Dec 18\./,
    );
    expect((row.spec as PostSpec).facts.news?.items).toHaveLength(3);
    await settings.setBendNewsOn(false);
    expect(
      (
        await news.handleNewsDraft(draft(), SUNDAY, {
          store: true,
          deps: deps(),
        })
      ).status,
    ).toBe(409);
    // A check still works while it's off.
    expect(
      (
        await news.handleNewsDraft(draft(), SUNDAY, {
          store: false,
          deps: deps(),
        })
      ).status,
    ).toBe(200);
    await settings.setBendNewsOn(true);
    expect(
      (
        await news.handleNewsDraft(draft(), MONDAY, {
          store: true,
          deps: deps(),
        })
      ).status,
    ).toBe(409);
    const later = { ...draft(), week_of: "2026-12-14" };
    const r2 = await news.handleNewsDraft(later, SUNDAY, {
      store: true,
      deps: deps(),
    });
    expect(r2.status).toBe(409);
    expect(JSON.stringify(r2.body)).toMatch(/plan's week_of \(2026-12-07\)/);
  });

  async function queued() {
    await news.handleNewsDraft(draft(), SUNDAY, { store: true, deps: deps() });
    return (await store.postById(1))!;
  }

  it("goes ahead untouched when the story's page is unchanged", async () => {
    const post = await queued();
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBeNull();
  });

  it("posts the first backup that holds when the story changed", async () => {
    const post = await queued();
    pages[`${BASE}news-0/`] =
      `Park news. ${quote(0)} This work was postponed until spring.`;
    pages[`${BASE}news-1/`] = "Gone.";
    const r = await news.bendNewsGate(post, MONDAY, fetchStub);
    expect(r).toBe("redrawn with backup 2");
    const [row] = await q(
      "select status, spec, caption, reason from social_posts",
    );
    expect(row.status).toBe("queued");
    expect(String(row.caption)).toMatch(/^Bend: Pine Nursery Park playground/);
    expect((row.spec as PostSpec).facts.news?.items).toHaveLength(1);
    expect(String(row.reason)).toMatch(/postponed/);
    expect(alerts.some((a) => /redrawn/.test(a.subject))).toBe(true);
  });

  /** The story a drawn news post leads with. */
  const leads = (spec: { slides: unknown[] }) =>
    (spec as PostSpec).facts.news?.items[0]?.headline ?? "";

  it("a backup whose slides fail the layout check gives way to the next", async () => {
    const post = await queued();
    pages[`${BASE}news-0/`] =
      `Park news. ${quote(0)} This work was postponed until spring.`;
    layoutNext = (spec) =>
      leads(spec).startsWith("Juniper Park")
        ? [{ slide: 2, kind: "hollow", text: "40% empty at the bottom" }]
        : [];
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBe(
      "redrawn with backup 2",
    );
    const [row] = await q("select caption, reason from social_posts");
    expect(String(row.caption)).toMatch(/^Bend: Pine Nursery Park/);
    expect(String(row.reason)).toMatch(
      /Backup 1 \(Juniper Park.*\): its slides failed the layout check: Slide 2: 40% empty at the bottom\./,
    );
  });

  it("drops a backup whose slides fail the layout check, and refuses a story that fails, the same when checking", async () => {
    // A failing backup: dropped with a warning, the hand-in goes on.
    layoutNext = (spec) =>
      leads(spec).startsWith("Juniper Park")
        ? [{ slide: 1, kind: "overflow", text: "words run off the card's box" }]
        : [];
    for (const store_ of [false, true]) {
      const r = await news.handleNewsDraft(draft(), SUNDAY, {
        store: store_,
        deps: deps(),
      });
      expect(r.status).toBe(200);
      const body = r.body as { warnings: string[]; spec: PostSpec };
      expect(body.warnings.join(" ")).toMatch(
        /backups\[0\] dropped: its slides fail the layout check\. Slide 1 \(the headline\): words run off the card's box\. Say the headline shorter\./,
      );
      expect(
        body.spec.facts.news?.items.map((x) => x.headline.split(" ")[0]),
      ).toEqual(["Harmon", "Pine"]);
    }
    // The story itself failing: refused, with what to change.
    await q("truncate social_posts restart identity cascade");
    layoutNext = (spec) =>
      leads(spec).startsWith("Harmon Park")
        ? [{ slide: 2, kind: "hollow", text: "40% empty at the bottom" }]
        : [];
    for (const store_ of [false, true]) {
      const r = await news.handleNewsDraft(draft(), SUNDAY, {
        store: store_,
        deps: deps(),
      });
      expect(r.status).toBe(422);
      expect("errors" in r.body && r.body.errors.join(" ")).toMatch(
        /Story: Slide 2 \(".+"\): 40% empty at the bottom\. Add a point/,
      );
    }
    expect(await q("select id from social_posts")).toHaveLength(0);
  });

  it("skips the post and tells James when no story holds", async () => {
    const post = await queued();
    for (const n of [0, 1, 2]) delete pages[`${BASE}news-${n}/`];
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toMatch(/skipped/);
    const [row] = await q("select status, reason from social_posts");
    expect(row.status).toBe("skipped");
    expect(String(row.reason)).toMatch(/no longer hold/);
    expect(alerts.some((a) => /skipped/.test(a.subject))).toBe(true);
  });

  it("skips a queued post once the switch is off, and waits when it can't be read", async () => {
    const post = await queued();
    const spy = vi
      .spyOn(settings, "bendNewsState")
      .mockResolvedValueOnce("unknown");
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toMatch(/waiting/);
    spy.mockRestore();
    const [still] = await q("select status from social_posts");
    expect(still.status).toBe("queued");
    await settings.setBendNewsOn(false);
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toMatch(/off/);
    const [row] = await q("select status from social_posts");
    expect(row.status).toBe("skipped");
  });

  it("one email for a week with nothing: Sunday night's; Monday records it quietly", async () => {
    const sun9 = new Date("2026-12-07T05:05:00Z"); // Sunday 9:05 pm Pacific
    expect(await news.bendNewsTomorrow(SUNDAY)).toBe("not yet");
    expect(await news.bendNewsTomorrow(sun9)).toMatch(/James told/);
    expect(
      await news.bendNewsTomorrow(new Date("2026-12-07T05:20:00Z")),
    ).toMatch(/already told/);
    const at = new Date("2026-12-07T15:45:00Z");
    expect(await news.bendNewsMissing(at)).toMatch(/James heard Sunday/);
    expect(await news.bendNewsMissing(at)).toBe("handed in");
    expect(await q("select status from social_posts")).toEqual([
      { status: "skipped" },
    ]);
    // One email in all, Sunday's.
    expect(alerts.map((a) => a.subject)).toEqual([
      "Bend family news: nothing queued for tomorrow",
    ]);
    await q("truncate social_posts restart identity cascade");
    expect(await news.bendNewsMissing(MONDAY)).toBe("not yet");
    expect(await news.bendNewsMissing(SUNDAY)).toBe("not its day");
  });

  it("turning the switch on Monday morning records nothing and sends nothing", async () => {
    await settings.setBendNewsOn(false);
    expect(await news.bendNewsTomorrow(new Date("2026-12-07T05:05:00Z"))).toBe(
      "off",
    );
    await settings.setBendNewsOn(true);
    expect(
      await news.bendNewsMissing(new Date("2026-12-07T15:45:00Z")),
    ).toMatch(/no Sunday check/);
    expect(await q("select id from social_posts")).toEqual([]);
    expect(alerts).toEqual([]);
  });

  it("emails James every candidate once, our words beside the page's, a veto on each", async () => {
    await queued();
    const previews = alerts.filter((a) =>
      /^Bend family news Monday/.test(a.subject),
    );
    expect(previews).toHaveLength(1);
    const p = previews[0];
    expect(p.key).toMatch(/^social:bend_news:preview:1:[0-9a-f]{10}$/);
    expect(p.priority).toBe(true);
    for (const n of [0, 1, 2]) {
      expect(p.text).toContain(`${BASE}news-${n}/`);
      expect(p.text).toContain(`"${quote(n)}"`);
    }
    const keys = (
      (await q("select spec from social_posts"))[0].spec as PostSpec
    ).facts.news!.items.map((it) => it.key);
    for (const k of keys)
      expect(p.text).toContain(
        `Don't post this one: ${SITE}/admin#bend-news-1-${k}`,
      );
    expect(p.text).toMatch(/until 7 am Monday/);
    // Recorded on every candidate, and never sent twice.
    const [row] = await q("select spec from social_posts");
    expect(
      (row.spec as PostSpec).facts.news!.items.every((it) => it.previewedAt),
    ).toBe(true);
    expect(await news.bendNewsPreviews(SUNDAY)).toEqual([]);
    expect(
      alerts.filter((a) => /^Bend family news Monday/.test(a.subject)),
    ).toHaveLength(1);
  });

  it("a preview that never went out holds the post; a late one gives James an hour", async () => {
    sendsFail = true;
    try {
      const post = await queued();
      const [row] = await q("select spec from social_posts");
      expect(
        (row.spec as PostSpec).facts.news!.items.some((it) => it.previewedAt),
      ).toBe(false);
      // 7:05: the gate holds, nothing is made.
      expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toMatch(
        /waiting \(James's preview hasn't gone out\)/,
      );
      // 7:10: Resend is back; the next run sends it, marked late.
      sendsFail = false;
      const at = new Date("2026-12-07T15:10:00Z");
      expect(await news.bendNewsPreviews(at)).toEqual(["1: preview sent"]);
      expect(alerts.at(-1)?.subject).toMatch(/^Late preview: /);
      expect(alerts.at(-1)?.text).toMatch(/after 8:10 am unless you say no/);
      expect(
        await news.bendNewsGate(
          post,
          new Date("2026-12-07T15:40:00Z"),
          fetchStub,
        ),
      ).toMatch(/went out late; he gets an hour/);
      expect(
        await news.bendNewsGate(
          post,
          new Date("2026-12-07T16:15:00Z"),
          fetchStub,
        ),
      ).toBeNull();
    } finally {
      sendsFail = false;
    }
  });

  it("James's veto: one story gives way to the next, all of them skip the week", async () => {
    const post = await queued();
    const keys = (post.spec as PostSpec).facts.news!.items.map((it) => it.key!);
    expect(await news.refuseNewsItem(1, keys[0])).toEqual({ ok: true });
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBe(
      "redrawn with backup 1",
    );
    const [row] = await q("select status, spec, caption from social_posts");
    expect(row.status).toBe("queued");
    expect(String(row.caption)).toMatch(/^Bend: Juniper Park/);
    // The rest, refused: skipped now.
    const left = (row.spec as PostSpec).facts.news!.items.map((it) => it.key!);
    for (const k of left)
      expect(await news.refuseNewsItem(1, k)).toEqual({ ok: true });
    expect((await q("select status from social_posts"))[0].status).toBe(
      "skipped",
    );
    // Once it's left the queue, the veto says so.
    expect(await news.refuseNewsItem(1, null)).toEqual({
      ok: false,
      error: "It's already skipped: nothing will go out.",
    });
    await q("update social_posts set status = 'publishing'");
    expect(await news.refuseNewsItem(1, null)).toMatchObject({
      ok: false,
      error: expect.stringMatching(
        /^Too late: it's publishing\. If it went out/,
      ),
    });
  });

  it("a veto that lands mid-run in a dry run: no dry run, no preview of one", async () => {
    await queued();
    alerts.length = 0;
    const r = await store.runSocial(MONDAY, {
      newsFetch: async (u) => {
        await news.refuseNewsItem(1, null);
        return fetchStub(u);
      },
    });
    expect(r.notes.join(" ")).toMatch(/1: no longer queued/);
    expect(r.notes.join(" ")).not.toMatch(/1: dry run/);
    expect(alerts.some((a) => /dry run/.test(a.subject))).toBe(false);
    expect((await q("select status from social_posts"))[0].status).toBe(
      "skipped",
    );
  });

  it("a veto that lands mid-run wins: nothing is made or published", async () => {
    await settings.setSocialSettings({ enabled: true, dryRun: false });
    process.env.VERCEL_ENV = "production";
    process.env.IG_ACCESS_TOKEN = "test-token";
    process.env.IG_USER_ID = "17841400000000";
    vi.stubGlobal("fetch", meta);
    try {
      await queued();
      // The whole post, refused while the gate reads the pages.
      const r1 = await store.runSocial(MONDAY, {
        fetchImpl: meta,
        newsFetch: async (u) => {
          await news.refuseNewsItem(1, null);
          return fetchStub(u);
        },
      });
      expect(r1.notes.join(" ")).toMatch(/1: no longer queued/);
      expect(calls.filter((c) => c.method === "POST")).toEqual([]);
      expect((await q("select status from social_posts"))[0].status).toBe(
        "skipped",
      );
      // The story alone, refused after the gate picked it: not made, and
      // the next run posts the backup instead.
      await q("truncate social_posts restart identity cascade");
      await queued();
      const key = ((await store.postById(1))!.spec as PostSpec).facts.news!
        .items[0].key!;
      const r2 = await store.runSocial(MONDAY, {
        fetchImpl: meta,
        newsFetch: async (u) => {
          if (u.endsWith("news-0/")) await news.refuseNewsItem(1, key);
          return fetchStub(u);
        },
      });
      expect(r2.notes.join(" ")).toMatch(/1: no longer queued/);
      expect(calls.filter((c) => c.method === "POST")).toEqual([]);
      const r3 = await store.runSocial(new Date("2026-12-07T15:20:00Z"), {
        fetchImpl: meta,
        newsFetch: fetchStub,
      });
      expect(r3.notes.join(" ")).toMatch(/1: redrawn with backup 1/);
    } finally {
      await settings.setSocialSettings({ dryRun: true });
      delete process.env.VERCEL_ENV;
      delete process.env.IG_ACCESS_TOKEN;
      delete process.env.IG_USER_ID;
    }
  });

  it("waits on a source that didn't answer, and never falls to a backup for it", async () => {
    const post = await queued();
    const flaky = async (u: string): Promise<NewsPage> =>
      u.endsWith("news-0/")
        ? { status: 503, main: "", title: "" }
        : fetchStub(u);
    expect(await news.bendNewsGate(post, MONDAY, flaky)).toMatch(
      /waiting .* answered 503/,
    );
    const [row] = await q("select status, spec from social_posts");
    expect(row.status).toBe("queued");
    expect((row.spec as PostSpec).facts.news?.items[0].headline).toMatch(
      /Harmon Park/,
    );
    // A 404 is a definite answer: the backup goes.
    const gone = async (u: string): Promise<NewsPage> =>
      u.endsWith("news-0/")
        ? { status: 404, main: "", title: "" }
        : fetchStub(u);
    expect(await news.bendNewsGate(post, MONDAY, gone)).toBe(
      "redrawn with backup 1",
    );
  });

  it("dry run: the gate, then the preview, and a Story frame per slide", async () => {
    await queued();
    const r = await store.runSocial(MONDAY, { newsFetch: fetchStub });
    expect(r.notes.join(" ")).toMatch(/1: dry run/);
    const [row] = await q(
      "select status, echo_status, echo_frames, spec from social_posts",
    );
    expect(row.status).toBe("dry_run");
    const n = (row.spec as { slides: unknown[] }).slides.length;
    expect(n).toBeGreaterThan(1);
    expect(echoes).toEqual([...Array(n).keys()]);
    expect((row.echo_frames as unknown[]).length).toBe(n);
  });

  it("live: a changed story gives way to a backup, then container, publish and Facebook", async () => {
    process.env.IG_ACCESS_TOKEN = "test-token";
    process.env.IG_USER_ID = "17841400000000";
    process.env.VERCEL_ENV = "production";
    process.env.SOCIAL_FACEBOOK = "on";
    process.env.FB_PAGE_ID = "1234567890";
    vi.stubGlobal("fetch", meta);
    try {
      await settings.setSocialSettings({ dryRun: false });
      await queued();
      pages[`${BASE}news-0/`] =
        "The page changed completely and now says nothing about it.";
      // 7:05: the story no longer holds; backup 1 is drawn in its place.
      let r = await store.runSocial(MONDAY, {
        fetchImpl: meta,
        newsFetch: fetchStub,
      });
      expect(r.notes.join(" ")).toMatch(/redrawn with backup 1/);
      expect(calls.filter((c) => c.path.endsWith("/media"))).toHaveLength(0);
      // 7:10: it holds now; the containers are made.
      r = await store.runSocial(new Date("2026-12-07T15:10:00Z"), {
        fetchImpl: meta,
        newsFetch: fetchStub,
      });
      expect(r.notes.join(" ")).toMatch(/container/);
      const parent = calls.find(
        (c) =>
          c.path.endsWith("/media") && c.body.get("media_type") === "CAROUSEL",
      );
      expect(parent?.body.get("caption")).toMatch(
        /^Bend: Juniper Park playground/,
      );
      // 7:31: it publishes, and Facebook gets the post's own page.
      r = await store.runSocial(new Date("2026-12-07T15:31:00Z"), {
        fetchImpl: meta,
        newsFetch: fetchStub,
      });
      const [row] = await q("select status, fb_post_id from social_posts");
      expect(row.status).toBe("published");
      const fbText = calls
        .filter((c) => c.path.startsWith("1234567890"))
        .map((c) => c.body.get("message") ?? c.body.get("caption") ?? "")
        .join("\n");
      expect(fbText).toContain("parkroulette.quest/social/1?from=fb");
      expect(fbText).not.toMatch(/link in bio/i);
    } finally {
      await settings.setSocialSettings({ dryRun: true });
      delete process.env.VERCEL_ENV;
      delete process.env.IG_ACCESS_TOKEN;
      delete process.env.IG_USER_ID;
    }
  });

  it("shares Monday with the park pairings: neither touches the other", async () => {
    // December 14 is a pairings Monday (#17): news at 7:30 am, pairings at 7:45 pm.
    const sun = new Date("2026-12-13T22:00:00Z");
    const r = await news.handleNewsDraft(
      { ...draft(), week_of: "2026-12-14" },
      sun,
      { store: true, deps: deps() },
    );
    expect(r.status).toBe(200);
    await q(`insert into social_posts (kind, slot_date, publish_at, origin, status, body, spec, media)
      values ('mashup', '2026-12-14', '2026-12-15T03:45:00Z', 'code', 'queued', '{}',
        '{"kind":"mashup","size":"feed","slides":[],"alts":[],"caption":null,"fbCaption":null,"headline":"","modelText":"","facts":{"parks":[],"events":[],"venues":[],"issue":null}}', '[]')`);
    // 7:05 am: the news goes (dry run); the pairings carousel isn't touched.
    await store.runSocial(new Date("2026-12-14T15:05:00Z"), {
      newsFetch: fetchStub,
    });
    const rows = await q("select kind, status from social_posts order by kind");
    expect(rows).toEqual([
      { kind: "bend_news", status: "dry_run" },
      { kind: "mashup", status: "queued" },
    ]);
    // 6:05 pm: the pairing day's check runs; the news post is left alone,
    // and none of its alerts is about the news.
    alerts.length = 0;
    const r2 = await store.runSocial(new Date("2026-12-15T02:05:00Z"), {
      newsFetch: fetchStub,
    });
    expect(r2.notes.join(" ")).not.toMatch(/bend_news: (skipped|failed)/);
    const [n] = await q(
      "select status from social_posts where kind = 'bend_news'",
    );
    expect(n.status).toBe("dry_run");
    expect(
      alerts.filter((a) => /bend_news|Bend family news/.test(a.subject)),
    ).toEqual([]);
    // And the news alerts never name the pairings.
    expect(await news.bendNewsMissing(new Date("2026-12-14T15:45:00Z"))).toBe(
      "handed in",
    );
    // 7:20 pm: the pairings carousel is due; #17's pairing hold runs (no
    // reel: it goes) and the news post isn't touched.
    const r3 = await store.runSocial(new Date("2026-12-15T03:20:00Z"), {
      newsFetch: fetchStub,
    });
    expect(r3.notes.join(" ")).toMatch(/2: dry run/);
    expect(
      await q("select kind, status from social_posts order by kind"),
    ).toEqual([
      { kind: "bend_news", status: "dry_run" },
      { kind: "mashup", status: "dry_run" },
    ]);
  });

  it("a refusal survives a re-hand-in, and the old email's links act on the live post", async () => {
    await queued();
    const keys = (
      (await store.postById(1))!.spec as PostSpec
    ).facts.news!.items.map((it) => it.key!);
    expect(await news.refuseNewsItem(1, keys[0])).toEqual({ ok: true });
    // The routine hands the same stories in again an hour later.
    const r = await news.handleNewsDraft(
      draft(),
      new Date("2026-12-06T23:00:00Z"),
      { store: true, deps: deps() },
    );
    expect(r.status).toBe(200);
    const id = (r.body as { id: number }).id;
    expect(id).toBe(2);
    const spec = ((await store.postById(2))!.spec as PostSpec).facts.news!;
    // The refused story never comes back: the next one leads.
    expect(spec.items.map((it) => it.headline)).toEqual([
      "Juniper Park playground closes for work",
      "Pine Nursery Park playground closes for work",
    ]);
    const post = (await store.postById(2))!;
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBeNull();
    // Backup 2's link in the first email still vetoes it, on the live row.
    expect(await news.refuseNewsItem(1, keys[2])).toEqual({ ok: true });
    expect(
      ((await store.postById(2))!.spec as PostSpec).facts.news!.items[1]
        .refused,
    ).toBe(true);
    // A refused story that isn't in the live post: the newest email has it.
    expect(await news.refuseNewsItem(1, keys[0])).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^This preview was replaced/),
    });
    // A routine that reworded the headline and came in by another link to
    // the same page (`?ref=home`) can't bring it back either.
    const ref = `${BASE}news-0/?ref=home`;
    pages[ref] = pages[`${BASE}news-0/`];
    const reworded = {
      ...story(0),
      headline: "Harmon Park's playground is closed for path work",
      source: { ...story(0).source, url: ref },
    };
    const r3 = await news.handleNewsDraft(
      { ...draft(0), story: story(1), backups: [reworded] },
      new Date("2026-12-06T23:30:00Z"),
      { store: true, deps: deps() },
    );
    expect(r3.status).toBe(200);
    const live = (
      (await store.postById((r3.body as { id: number }).id))!.spec as PostSpec
    ).facts.news!.items;
    expect(live.map((it) => [it.headline, it.refused ?? false])).toEqual([
      ["Juniper Park playground closes for work", false],
      ["Harmon Park's playground is closed for path work", true],
    ]);
    // Every story refused: a hand-in of only those is refused.
    const only = { ...draft(0), story: story(0) };
    expect(
      (
        await news.handleNewsDraft(only, new Date("2026-12-07T00:00:00Z"), {
          store: true,
          deps: deps(),
        })
      ).status,
    ).toBe(409);
  });

  it("an old email's no for a story the live post dropped still holds", async () => {
    await queued();
    const keys = (
      (await store.postById(1))!.spec as PostSpec
    ).facts.news!.items.map((it) => it.key!);
    // The routine hands in the story alone (no backups): Pine Nursery is out.
    await news.handleNewsDraft(
      { ...draft(0), story: story(0) },
      new Date("2026-12-06T23:00:00Z"),
      { store: true, deps: deps() },
    );
    expect(await news.refuseNewsItem(1, keys[2])).toMatchObject({
      ok: false,
      error: expect.stringMatching(/stays off for this Monday/),
    });
    // A later hand-in with it can't bring it back.
    const r = await news.handleNewsDraft(
      { ...draft(0), story: story(0), backups: [story(2)] },
      new Date("2026-12-06T23:30:00Z"),
      { store: true, deps: deps() },
    );
    const items = (
      (await store.postById((r.body as { id: number }).id))!.spec as PostSpec
    ).facts.news!.items;
    expect(items.map((it) => it.refused ?? false)).toEqual([false, true]);
  });

  it("the gate skips a story refused in another hand-in, even if this row missed it", async () => {
    const post = await queued();
    // James's refusal of the story sits only on an older row for Monday.
    await q(
      `insert into social_posts (kind, slot_date, publish_at, origin, body, spec, media, status)
       select kind, slot_date, publish_at, origin, body,
         jsonb_set(spec, '{facts,news,items,0,refused}', 'true'), media, 'replaced'
       from social_posts where id = 1`,
    );
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBe(
      "redrawn with backup 1",
    );
  });

  it("a refusal follows the page a link redirected to", () => {
    expect(
      news.sameCandidate(
        {
          key: "a",
          source: {
            name: "",
            url: "https://www.deschutes.org/x?ref=1",
            quotes: [],
          },
        },
        {
          key: "b",
          source: { name: "", url: "https://short.example/y", quotes: [] },
          finalUrl: "https://www.deschutescounty.gov/x",
        },
      ),
    ).toBe(true);
  });

  it("a veto sent while a re-hand-in is drawn holds on the new post", async () => {
    await queued();
    const key = ((await store.postById(1))!.spec as PostSpec).facts.news!
      .items[1].key!;
    let reply: unknown = null;
    // James taps "Don't post this one" (backup 1) from the first email
    // while the routine's second hand-in is being drawn.
    onRender = async () => {
      reply = await news.refuseNewsItem(1, key);
    };
    const r = await news.handleNewsDraft(
      draft(),
      new Date("2026-12-06T23:00:00Z"),
      { store: true, deps: deps() },
    );
    expect(r.status).toBe(200);
    expect(reply).toEqual({ ok: true });
    const items = ((await store.postById(2))!.spec as PostSpec).facts.news!
      .items;
    expect(items.map((it) => it.refused ?? false)).toEqual([
      false,
      true,
      false,
    ]);
    // The first email's link now reaches the live post, never "Too late".
    expect(await news.refuseNewsItem(1, items[2].key!)).toEqual({ ok: true });
  });

  it("the veto stops a post being made until its post container exists", async () => {
    await queued();
    await q("update social_posts set status = 'creating'");
    expect(await news.refuseNewsItem(1, null)).toEqual({
      ok: true,
      note: "Stopped before it went up.",
    });
    expect((await q("select status from social_posts"))[0].status).toBe(
      "skipped",
    );
    // The story alone, while it's being made: skipped too.
    await q("update social_posts set status = 'creating', reason = null");
    const key = ((await store.postById(1))!.spec as PostSpec).facts.news!
      .items[0].key!;
    expect(await news.refuseNewsItem(1, key)).toEqual({
      ok: true,
      note: "Stopped before it went up.",
    });
    expect((await q("select status from social_posts"))[0].status).toBe(
      "skipped",
    );
    // With its post container made, it's too late, and says when.
    await q(
      "update social_posts set status = 'creating', container_id = 'C1', spec = jsonb_set(spec, '{facts,news,items,0,refused}', 'false')",
    );
    const late = await news.refuseNewsItem(1, null);
    expect(late.ok).toBe(false);
    expect(late.ok ? "" : late.error).toMatch(
      /^Too late: it's creating\. If it went out/,
    );
  });

  it("a veto while the slides go up stops the post container", async () => {
    await settings.setSocialSettings({ enabled: true, dryRun: false });
    process.env.VERCEL_ENV = "production";
    process.env.IG_ACCESS_TOKEN = "test-token";
    process.env.IG_USER_ID = "17841400000000";
    try {
      await queued();
      let vetoed = false;
      const metaVeto = async (u: RequestInfo | URL, init?: RequestInit) => {
        const res = await meta(u, init);
        if (!vetoed && init?.method === "POST") {
          vetoed = true;
          // The story's refusal lands mid-run (its status not yet moved):
          // the re-read before the post container sees it.
          await q(
            "update social_posts set spec = jsonb_set(spec, '{facts,news,items,0,refused}', 'true')",
          );
        }
        return res;
      };
      vi.stubGlobal("fetch", metaVeto);
      const r = await store.runSocial(MONDAY, {
        fetchImpl: metaVeto as typeof fetch,
        newsFetch: fetchStub,
      });
      expect(r.notes.join(" ")).toMatch(/1: no longer creating/);
      expect(calls.some((c) => c.body.get("media_type") === "CAROUSEL")).toBe(
        false,
      );
      expect((await q("select status from social_posts"))[0].status).toBe(
        "skipped",
      );
      // Its slides already up from an earlier run, its story refused
      // since: the read just before the post container stops it.
      await q(
        `update social_posts set status = 'creating', reason = null, child_ids = array['c1','c2','c3'], spec = jsonb_set(spec, '{facts,news,items,0,refused}', 'true')`,
      );
      calls.length = 0;
      vetoed = true;
      const r2 = await store.runSocial(new Date("2026-12-07T15:10:00Z"), {
        fetchImpl: metaVeto as typeof fetch,
        newsFetch: fetchStub,
      });
      expect(r2.notes.join(" ")).toMatch(/1: no longer creating/);
      expect(calls.some((c) => c.body.get("media_type") === "CAROUSEL")).toBe(
        false,
      );
      expect((await q("select status from social_posts"))[0].status).toBe(
        "skipped",
      );
    } finally {
      await settings.setSocialSettings({ dryRun: true });
      delete process.env.VERCEL_ENV;
      delete process.env.IG_ACCESS_TOKEN;
      delete process.env.IG_USER_ID;
    }
  });

  it("a pinned story whose day passed comes off quietly", async () => {
    await queued();
    await q(
      "update social_posts set status = 'published', published_at = '2026-12-07T15:31:00Z'",
    );
    alerts.length = 0;
    expect(
      await news.bendNewsPinCheck(new Date("2026-12-12T17:00:00Z"), fetchStub),
    ).toEqual(["1: still pinned"]);
    // Dec 19: it ran through Dec 18.
    expect(
      await news.bendNewsPinCheck(new Date("2026-12-19T17:00:00Z"), fetchStub),
    ).toEqual([]);
    await q(
      'update social_posts set slot_date = \'2026-12-14\', spec = jsonb_set(spec, \'{facts,news,items,0,when}\', \'{"kind":"until","to":"2026-12-15"}\')',
    );
    expect(
      await news.bendNewsPinCheck(new Date("2026-12-16T17:00:00Z"), fetchStub),
    ).toEqual(["1: unpinned (date passed)"]);
    const [row] = await q("select spec from social_posts");
    expect((row.spec as PostSpec).facts.news?.unpinned).toBe("date passed");
    expect(alerts.some((a) => /unpinned/.test(a.subject))).toBe(false);
  });

  it("unpins the week's story once a day if its page stops holding it", async () => {
    await queued();
    await q(
      "update social_posts set status = 'published', published_at = '2026-12-07T15:31:00Z'",
    );
    const tue = new Date("2026-12-08T17:00:00Z");
    expect(await news.bendNewsPinCheck(tue, fetchStub)).toEqual([
      "1: still pinned",
    ]);
    // Once a day.
    expect(await news.bendNewsPinCheck(tue, fetchStub)).toEqual([]);
    pages[`${BASE}news-0/`] = `Park news. ${quote(0)} This work was canceled.`;
    const wed = new Date("2026-12-09T17:00:00Z");
    expect(await news.bendNewsPinCheck(wed, fetchStub)).toEqual([
      "1: unpinned",
    ]);
    const [row] = await q("select spec from social_posts");
    expect((row.spec as PostSpec).facts.news?.unpinned).toMatch(/canceled/);
    expect(alerts.some((a) => /unpinned/.test(a.subject))).toBe(true);
    // Unpinned stays unpinned (it's never checked again).
    expect(
      await news.bendNewsPinCheck(new Date("2026-12-10T17:00:00Z"), fetchStub),
    ).toEqual([]);
    // Unpinned for any reason but its date passing (a banned word in its
    // opening, say): off the pin, "Plans changed" on its page, an email.
    await q("update social_posts set spec = spec #- '{facts,news,unpinned}'");
    alerts.length = 0;
    pages[`${BASE}news-0/`] = `Police news. ${quote(0)} More text.`;
    expect(
      await news.bendNewsPinCheck(new Date("2026-12-11T17:00:00Z"), fetchStub),
    ).toEqual(["1: unpinned"]);
    expect(alerts.some((a) => /unpinned/.test(a.subject))).toBe(true);
  });

  it("the plan reads each source's front page: walled, moved, empty or fine", async () => {
    const plan = await news.newsPlan(SUNDAY, async (u) =>
      u.includes("tripcheck") || u.includes("ci.sisters")
        ? { status: 200, main: "", title: "", blocked: "cloudflare" }
        : u.includes("deschutes.org")
          ? {
              status: 0,
              movedOff: true,
              finalUrl: "https://www.deschutescounty.gov/",
              main: "",
              title: "",
            }
          : { status: 200, main: "x".repeat(500), title: "Home" },
    );
    const by = (h: string) => plan.sources.find((s) => s.host === h);
    expect(by("bendparksandrec.org")).toMatchObject({
      usable: true,
      health: "ok: reads",
    });
    expect(by("ci.sisters.or.us")).toMatchObject({
      usable: false,
      health: "walled: shows a bot check",
    });
    expect(by("deschutes.org")).toMatchObject({
      usable: false,
      health: "moved: redirects to deschutescounty.gov",
    });
    expect(plan.topics.map((t) => t.id)).not.toContain("snow");
  });

  it("settings still read before migration 0041; the switch reads unknown", async () => {
    await q("alter table news_settings drop column bend_news_on");
    try {
      await q("delete from news_settings");
      const s = await settings.getSocialSettings();
      expect(s.enabled).toBe(true);
      expect(await settings.bendNewsState()).toBe("unknown");
    } finally {
      await q(
        "alter table news_settings add column bend_news_on boolean default false not null",
      );
    }
  });

  it("a dry run never counts as told; a published story does", async () => {
    await queued();
    await q("update social_posts set status = 'dry_run'");
    const next = "2026-12-14";
    expect((await news.newsDeps(next, SUNDAY, fetchStub)).recent).toEqual([]);
    await q("update social_posts set status = 'published'");
    const told = (await news.newsDeps(next, SUNDAY, fetchStub)).recent;
    // The story it showed, not its backups.
    expect(told.map((x) => x.url)).toEqual([`${BASE}news-0/`]);
  });

  it("a re-check that breaks tells James and tries again; late, it's skipped", async () => {
    await queued();
    const broken = (() => {
      throw new Error("reader broke");
    }) as unknown as (url: string) => Promise<NewsPage>;
    let r = await store.runSocial(MONDAY, { newsFetch: broken });
    expect(r.notes.join(" ")).toMatch(/news re-check failed \(reader broke\)/);
    expect(alerts.some((a) => /news re-check failed/.test(a.subject))).toBe(
      true,
    );
    const [row] = await q("select status from social_posts");
    expect(row.status).toBe("queued");
    r = await store.runSocial(new Date("2026-12-07T17:45:00Z"), {
      newsFetch: broken,
    });
    const [late] = await q("select status from social_posts");
    expect(late.status).toBe("skipped");
  });
});
