import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "./alerts";
import type { FamiliarPlace } from "./familiarity";
import type { Plan } from "./news/plan-types";

/**
 * Place familiarity against a real (local) Postgres: the budget (its own
 * table), our own stamps, and that nothing but a request count is ever
 * written. Opt-in: set TEST_DATABASE_URL. Google is a stub; nothing leaves.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

const alerts: Alert[] = [];
vi.mock("./alerts", async (orig) => ({
  ...(await orig<typeof import("./alerts")>()),
  alertLater: (a: Alert) => alerts.push(a),
}));

let calls = 0;
const google = (async () => {
  calls++;
  return Response.json({ id: "x", userRatingCount: 150 });
}) as unknown as typeof fetch;

const pine = (over: Partial<FamiliarPlace> = {}): FamiliarPlace => ({
  ref: "park:pine-nursery-park-bend",
  name: "Pine Nursery Park",
  town: "Bend",
  kind: "park",
  placeId: "ChIJpine",
  ...over,
});

describe.skipIf(!local)("place familiarity, against Postgres", () => {
  let data: typeof import("./familiarity-data");
  let q: (s: string) => Promise<Record<string, unknown>[]>;
  const NOW = new Date("2026-12-03T12:30:00Z");

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    data = await import("./familiarity-data");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) =>
      db.execute(sql.raw(s)) as unknown as Promise<Record<string, unknown>[]>;
  });
  beforeEach(async () => {
    calls = 0;
    alerts.length = 0;
    await q(
      "truncate places_familiarity_usage, places_usage, news_plans, visits, explorers, crews, parks restart identity cascade",
    );
  });

  it("counts each request in its own table, and writes nothing else", async () => {
    const f = await data.familiarityFor(
      [pine(), pine({ ref: "venue:x", kind: "venue", placeId: "ChIJx" })],
      NOW,
      { fetchImpl: google, key: "k" },
    );
    expect(f.status).toBe("ok");
    expect(alerts).toEqual([]);
    expect(Object.fromEntries(f.tiers)).toEqual({
      "park:pine-nursery-park-bend": "known",
      "venue:x": "known",
    });
    expect(calls).toBe(2);
    const rows = await q("select * from places_familiarity_usage");
    expect(rows).toEqual([expect.objectContaining({ requests: 2 })]);
    // Neither the count nor a tier is anywhere in the row.
    expect(JSON.stringify(rows)).not.toMatch(/150|known|discovery/);
    // The pairings' table is never touched.
    expect(await q("select * from places_usage")).toEqual([]);
  });

  it("the pairings' own budgets (the real code) still write places_usage", async () => {
    // social/store.ts placesBudget and pairing-pages-data.ts spendDetail,
    // with the SQL Drizzle generates from the new schema.
    const { placesBudget } = await import("./social/store");
    const { spendDetail } = await import("./pairing-pages-data");
    await placesBudget(NOW)();
    await placesBudget(NOW)();
    await spendDetail(NOW);
    expect(await q("select requests, details from places_usage")).toEqual([
      { requests: 2, details: 1 },
    ]);
    // And they never touch familiarity's table.
    expect(await q("select * from places_familiarity_usage")).toEqual([]);
  });

  it("50 lookups at once against a cap of 40 spend exactly 40", async () => {
    const spend = data.familiarityBudget(NOW, { day: 40, month: 1000 });
    const got = await Promise.allSettled(
      Array.from({ length: 50 }, () => spend()),
    );
    expect(got.filter((g) => g.status === "fulfilled")).toHaveLength(40);
    expect(await q("select requests from places_familiarity_usage")).toEqual([
      { requests: 40 },
    ]);
  });

  it("a spent day: unknown, with no request", async () => {
    await q(
      `insert into places_familiarity_usage (day, requests) values ('2026-12-03', ${data.FAMILIARITY_PER_DAY})`,
    );
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: "k",
    });
    expect(f.status).toBe("budget");
    expect(f.tiers.get("park:pine-nursery-park-bend")).toBeNull();
    expect(calls).toBe(0);
    // James hears once a day (the alert's key), not silence.
    expect(alerts.at(-1)).toMatchObject({
      key: "familiarity:budget:day:2026-12-03",
      subject: "Familiarity lookups paused for today",
    });
  });

  it("a spent month (800, under Google's free 1,000): unknown, with no request", async () => {
    expect(data.FAMILIARITY_PER_MONTH).toBe(800);
    await q(
      `insert into places_familiarity_usage (day, requests) values ('2026-12-01', 790), ('2026-12-02', 10), ('2026-11-30', 500)`,
    );
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: "k",
    });
    expect(f.status).toBe("budget");
    expect(calls).toBe(0);
    // Once a month, not every day until the 1st.
    expect(alerts.at(-1)).toMatchObject({
      key: "familiarity:budget:month:2026-12",
      subject: "Familiarity lookups paused for the month",
      everyMinutes: 31 * 24 * 60,
    });
  });

  it("before its migration (no table): unknown, nothing fetched, nothing thrown", async () => {
    await q("alter table places_familiarity_usage rename to pfu_hidden");
    try {
      const f = await data.familiarityFor([pine()], NOW, {
        fetchImpl: google,
        key: "k",
      });
      expect(f.status).toBe("budget");
      expect(f.tiers.get("park:pine-nursery-park-bend")).toBeNull();
      expect(calls).toBe(0);
      // A real problem, said as one (not "hit its cap").
      expect(alerts.at(-1)).toMatchObject({
        key: "familiarity:budget:unavailable:2026-12-03",
        subject: "Familiarity lookups: the usage table can't be read",
      });
    } finally {
      await q("alter table pfu_hidden rename to places_familiarity_usage");
    }
  });

  it("no key: unknown, nothing spent", async () => {
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: undefined,
    });
    expect(f.status).toBe("no_key");
    expect(calls).toBe(0);
    expect(alerts).toEqual([]);
    expect(await q("select * from places_familiarity_usage")).toEqual([]);
  });

  it("a park our families stamp a lot leans toward staple", async () => {
    await q(
      `insert into parks (slug, name, city, lat, lng, approved_at, features)
       values ('pine-nursery-park-bend', 'Pine Nursery Park', 'Bend', 44.07, -121.27, now(), '{}')`,
    );
    for (let i = 1; i <= 20; i++) {
      await q(
        `insert into crews (name, color, join_code, friend_code) values ('C${i}', 'blue', 'j${i}', 'f${i}')`,
      );
      await q(
        `insert into explorers (crew_id, name, color, avatar) values (${i}, 'E${i}', 'blue', 'x')`,
      );
      await q(
        `insert into visits (park_id, crew_id, logged_by, visited_on) values (1, ${i}, ${i}, '2026-10-01')`,
      );
    }
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: "k",
    });
    // 150 reviews is known in Bend; 20 of our families make it a staple.
    expect(f.tiers.get("park:pine-nursery-park-bend")).toBe("staple");
  });

  it("storing a plan never keeps its familiarity (the real storePlan)", async () => {
    const { storePlan, getStoredPlan } = await import("./news/data");
    const live = {
      issue_date: "2026-12-03",
      generated_at: "2026-12-03T12:00:00Z",
      wheel_pick: { slug: "pine-nursery-park-bend" },
      lessons: [],
      familiarity: {
        status: "ok",
        places: [{ ref: "park:pine-nursery-park-bend", tier: "staple" }],
        guidance: {},
      },
    } as unknown as Plan;
    await storePlan(live);
    const [row] = await q(
      "select plan::text as plan from news_plans where issue_date = '2026-12-03'",
    );
    expect(String(row.plan)).not.toMatch(/familiarity|staple|lessons/);
    expect((await getStoredPlan("2026-12-03"))?.wheel_pick?.slug).toBe(
      "pine-nursery-park-bend",
    );
    // The live plan the caller holds is untouched.
    expect(live.familiarity).toBeDefined();
  });
});
