import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewsDeps, NewsPage } from "./bend-news";
import type { PostSpec } from "./model";

/**
 * Bend family news against a real (local) Postgres: the hand-in, the
 * switch, the re-check before posting and the missing-week alert.
 * Opt-in: set TEST_DATABASE_URL. Pages, rendering and Blob are stubs.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

const alerts: { key: string; subject: string; text: string }[] = [];
vi.mock("@/lib/alerts", () => ({
  alertLater: (a: { key: string; subject: string; text: string }) =>
    alerts.push(a),
  sendAlert: async () => {},
}));
let renders = 0;
vi.mock("./render", () => ({
  renderPost: async (spec: { slides: unknown[] }) => {
    renders++;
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
}));

const BASE = "https://www.bendparksandrec.org/";
let pages: Record<string, string> = {};
const fetchStub = async (url: string): Promise<NewsPage> =>
  pages[url] != null
    ? { status: 200, text: pages[url] }
    : { status: 404, text: "" };

const item = (n: number) => ({
  topic: "park_project",
  town: "Bend",
  headline: `Park number ${["one", "two", "three", "four"][n]} gets work`,
  what: "Crews start on the paths this month, and the playground stays open.",
  when: { kind: "as_of" },
  source: {
    url: `${BASE}news-${n}/`,
    quotes: [`The playground at park ${n} remains open during the path work.`],
  },
});

const draft = (n = 4) => ({
  type: "bend_news",
  week_of: "2026-12-07",
  items: Array.from({ length: n }, (_, i) => item(i)),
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

describe.skipIf(!local)("Bend family news, against Postgres", () => {
  let news: typeof import("./bend-news-store");
  let settings: typeof import("./settings");
  let q: (s: string) => Promise<Record<string, unknown>[]>;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    news = await import("./bend-news-store");
    settings = await import("./settings");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) =>
      db.execute(sql.raw(s)) as unknown as Promise<Record<string, unknown>[]>;
  });
  beforeEach(async () => {
    await q("truncate social_posts restart identity cascade");
    await settings.setBendNewsOn(true);
    alerts.length = 0;
    pages = Object.fromEntries(
      [0, 1, 2, 3].map((n) => [
        `${BASE}news-${n}/`,
        `Park news. The playground at park ${n} remains open during the path work. More text.`,
      ]),
    );
  });

  it("plans Monday's slot until hand-ins close, then the next one", () => {
    expect(news.newsWeek(SUNDAY)).toBe("2026-12-07");
    expect(news.newsWeek(MONDAY)).toBe("2026-12-14");
  });

  it("queues a good hand-in, and refuses one while the switch is off", async () => {
    const r = await news.handleNewsDraft(draft(), SUNDAY, {
      store: true,
      deps: deps(),
    });
    expect(r.status).toBe(200);
    const [row] = await q(
      "select kind, slot_date::text as d, status, origin, caption from social_posts",
    );
    expect(row).toMatchObject({
      kind: "bend_news",
      d: "2026-12-07",
      status: "queued",
      origin: "writer",
    });
    expect(String(row.caption)).toMatch(/^Bend family news/);
    await settings.setBendNewsOn(false);
    const off = await news.handleNewsDraft(draft(), SUNDAY, {
      store: true,
      deps: deps(),
    });
    expect(off.status).toBe(409);
    // A check still works while it's off.
    const chk = await news.handleNewsDraft(draft(), SUNDAY, {
      store: false,
      deps: deps(),
    });
    expect(chk.status).toBe(200);
    // Too late for Monday.
    await settings.setBendNewsOn(true);
    const late = await news.handleNewsDraft(draft(), MONDAY, {
      store: true,
      deps: deps(),
    });
    expect(late.status).toBe(409);
  });

  async function queued() {
    await news.handleNewsDraft(draft(), SUNDAY, { store: true, deps: deps() });
    const { postById } = await import("./store");
    return (await postById(1))!;
  }

  it("goes ahead untouched when every page still holds", async () => {
    const post = await queued();
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toBeNull();
  });

  it("drops a changed item and redraws the post", async () => {
    const post = await queued();
    pages[`${BASE}news-2/`] = "The path work is postponed.";
    const r = await news.bendNewsGate(post, MONDAY, fetchStub);
    expect(r).toMatch(/redrawn without 1/);
    const [row] = await q("select status, spec, reason from social_posts");
    expect(row.status).toBe("queued");
    const spec = row.spec as PostSpec;
    expect(spec.facts.news?.items).toHaveLength(3);
    expect(spec.slides).toHaveLength(5);
    expect(String(row.reason)).toMatch(/Park number three/);
  });

  it("skips the post and tells James under three items", async () => {
    const post = await queued();
    delete pages[`${BASE}news-0/`];
    pages[`${BASE}news-1/`] = "Gone.";
    const r = await news.bendNewsGate(post, MONDAY, fetchStub);
    expect(r).toMatch(/skipped/);
    const [row] = await q("select status, reason from social_posts");
    expect(row.status).toBe("skipped");
    expect(String(row.reason)).toMatch(/Only 2 items held up/);
    expect(alerts.some((a) => /skipped/.test(a.subject))).toBe(true);
  });

  it("skips a queued post once the switch is turned off", async () => {
    const post = await queued();
    await settings.setBendNewsOn(false);
    expect(await news.bendNewsGate(post, MONDAY, fetchStub)).toMatch(/off/);
    const [row] = await q("select status from social_posts");
    expect(row.status).toBe("skipped");
  });

  it("records a Monday with nothing handed in, once", async () => {
    const at = new Date("2026-12-07T15:45:00Z");
    expect(await news.bendNewsMissing(at)).toMatch(/nothing handed in/);
    expect(await news.bendNewsMissing(at)).toBe("handed in");
    const rows = await q("select status from social_posts");
    expect(rows).toEqual([{ status: "skipped" }]);
    expect(alerts.filter((a) => /skipped/.test(a.subject))).toHaveLength(1);
    // Before the slot, and on other days: nothing.
    await q("truncate social_posts restart identity cascade");
    expect(await news.bendNewsMissing(MONDAY)).toBe("not yet");
    expect(await news.bendNewsMissing(SUNDAY)).toBe("not its day");
  });
});
