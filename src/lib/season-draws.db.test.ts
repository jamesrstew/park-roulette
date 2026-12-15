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
    await q("delete from alert_log where key like 'season:digest%'");
  });

  it("is off until it's turned on, and turns back off", async () => {
    expect(await settings.getSeasonDrawsOn()).toBe(false);
    await settings.setSeasonDrawsOn(true);
    expect(await settings.getSeasonDrawsOn()).toBe(true);
    expect((await settings.socialAdmin()).seasonDraws).toBe(true);
    await settings.setSeasonDrawsOn(false);
    expect(await settings.getSeasonDrawsOn()).toBe(false);
  });

  it("previews on three Mondays while off, the third marked last, then stops", async () => {
    const { seasonDigestWeekly, digestEmail } = await import("./season-digest");
    const mon = (d: string) => new Date(`${d}T19:00:00Z`);
    await q(
      "delete from alert_log where key like 'season:digest%' or key = '_hour'",
    );
    await settings.setSeasonDrawsOn(false);
    expect(await seasonDigestWeekly(mon("2027-12-07"))).toBe("not monday");
    await settings.setSeasonDrawsOn(true);
    expect(await seasonDigestWeekly(mon("2027-12-06"))).toBe("draws on");
    // Touching the switch starts three previews over.
    await settings.setSeasonDrawsOn(false);
    expect(await seasonDigestWeekly(mon("2027-12-06"))).toBe("sent");
    expect(await settings.getSeasonDigestUntil()).toBe("2027-12-20");
    expect(await seasonDigestWeekly(mon("2027-12-13"))).toBe("sent");
    expect(await seasonDigestWeekly(mon("2027-12-20"))).toBe("sent");
    expect(await seasonDigestWeekly(mon("2027-12-27"))).toBe("ended");
    expect(digestEmail(["x"], "2027-12-13", "2027-12-20").subject).not.toMatch(
      /Last preview/,
    );
    expect(digestEmail(["x"], "2027-12-20", "2027-12-20").subject).toMatch(
      /^Last preview/,
    );
    // Touched again: it starts over.
    await settings.setSeasonDrawsOn(false);
    expect(await settings.getSeasonDigestUntil()).toBeNull();
    expect(await seasonDigestWeekly(mon("2027-12-27"))).toBe("sent");
  });
});
