import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Season draws' switch against a real (local) Postgres: off by default,
 * James turns it on in /admin, and the weekly digest stays quiet while
 * it's on. Opt-in: set TEST_DATABASE_URL.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

describe.skipIf(!local)("season draws' switch, against Postgres", () => {
  let settings: typeof import("./social/settings");
  let q: (s: string) => Promise<unknown>;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    settings = await import("./social/settings");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) => db.execute(sql.raw(s));
    await q("update news_settings set season_draws_on = false where id = 1");
  });
  afterAll(async () => {
    await q("update news_settings set season_draws_on = false where id = 1");
    await q("delete from alert_log where key = 'season:digest'");
  });

  it("is off until it's turned on, and turns back off", async () => {
    expect(await settings.getSeasonDrawsOn()).toBe(false);
    await settings.setSeasonDrawsOn(true);
    expect(await settings.getSeasonDrawsOn()).toBe(true);
    expect((await settings.socialAdmin()).seasonDraws).toBe(true);
    await settings.setSeasonDrawsOn(false);
    expect(await settings.getSeasonDrawsOn()).toBe(false);
  });

  it("sends the digest only on a Monday, and only while draws are off", async () => {
    const { seasonDigestWeekly } = await import("./season-digest");
    const count = async () =>
      Number(
        (
          (await q(
            "select count(*)::int as n from alert_log where key = 'season:digest'",
          )) as unknown as { n: number }[]
        )[0]?.n ?? 0,
      );
    await q("delete from alert_log where key = 'season:digest'");
    // Tuesday, Dec 7, 2027: no digest.
    await seasonDigestWeekly(new Date("2027-12-07T19:00:00Z"));
    await new Promise((r) => setTimeout(r, 50));
    expect(await count()).toBe(0);
    // Monday, with draws on: none either.
    await settings.setSeasonDrawsOn(true);
    await seasonDigestWeekly(new Date("2027-12-06T19:00:00Z"));
    await new Promise((r) => setTimeout(r, 50));
    expect(await count()).toBe(0);
    // Monday, draws off: one.
    await settings.setSeasonDrawsOn(false);
    await seasonDigestWeekly(new Date("2027-12-06T19:00:00Z"));
    await new Promise((r) => setTimeout(r, 200));
    expect(await count()).toBe(1);
  });
});
