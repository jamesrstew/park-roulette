import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FamiliarPlace } from "./familiarity";

/**
 * Place familiarity against a real (local) Postgres: the budget, our own
 * stamps, and that nothing but a request count is ever written. Opt-in:
 * set TEST_DATABASE_URL. Google is a stub; nothing leaves.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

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
    await q(
      "truncate places_usage, visits, explorers, crews, parks restart identity cascade",
    );
  });

  it("counts each request, and writes nothing else", async () => {
    const f = await data.familiarityFor(
      [pine(), pine({ ref: "venue:x", kind: "venue", placeId: "ChIJx" })],
      NOW,
      { fetchImpl: google, key: "k" },
    );
    expect(f.status).toBe("ok");
    expect(Object.fromEntries(f.tiers)).toEqual({
      "park:pine-nursery-park-bend": "known",
      "venue:x": "discovery",
    });
    expect(calls).toBe(2);
    const rows = await q("select * from places_usage");
    expect(rows).toEqual([
      expect.objectContaining({
        requests: 0,
        details: 0,
        familiarity: 2,
      }),
    ]);
    // Neither the count nor a tier is anywhere in the row.
    expect(JSON.stringify(rows)).not.toMatch(/150|known|discovery/);
  });

  it("a spent day: unknown, with no request", async () => {
    await q(
      `insert into places_usage (day, familiarity) values ('2026-12-03', ${data.FAMILIARITY_PER_DAY})`,
    );
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: "k",
    });
    expect(f.status).toBe("budget");
    expect(f.tiers.get("park:pine-nursery-park-bend")).toBeNull();
    expect(calls).toBe(0);
  });

  it("a spent month (Google's free 1,000): unknown, with no request", async () => {
    await q(
      `insert into places_usage (day, familiarity) values ('2026-12-01', ${data.FAMILIARITY_PER_MONTH - 10}), ('2026-12-02', 10), ('2026-11-30', 500)`,
    );
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: "k",
    });
    expect(f.status).toBe("budget");
    expect(calls).toBe(0);
  });

  it("no key: unknown, nothing spent", async () => {
    const f = await data.familiarityFor([pine()], NOW, {
      fetchImpl: google,
      key: undefined,
    });
    expect(f.status).toBe("no_key");
    expect(calls).toBe(0);
    expect(await q("select * from places_usage")).toEqual([]);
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
});
