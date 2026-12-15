import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The season phrase check's records against a real (local) Postgres: a
 * draft's findings are kept once, Monday's email lists the week's, and
 * the refuse setting starts off. Opt-in: set TEST_DATABASE_URL.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

describe.skipIf(!local)("season phrase findings, against Postgres", () => {
  let store: typeof import("./season-phrases-store");
  let q: (s: string) => Promise<unknown>;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    store = await import("./season-phrases-store");
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) => db.execute(sql.raw(s));
    await q("delete from season_phrase_findings");
    await q(
      "delete from alert_log where key like 'season:phrases%' or key = '_hour'",
    );
  });
  afterAll(async () => {
    await q("delete from season_phrase_findings");
    await q(
      "update news_settings set season_phrases_refuse = false where id = 1",
    );
  });

  it("starts warn-only", async () => {
    expect(await store.getSeasonPhrasesRefuse()).toBe(false);
  });

  it("keeps each draft's phrase once, and emails the week's on Monday", async () => {
    const f = {
      phrase: "Splash Pad",
      message: 'unpack: "splash pad" sells ...',
    };
    await store.recordPhraseFindings("unpack", "2027-12-08", [f]);
    // Handed in again: still one row.
    await store.recordPhraseFindings("unpack", "2027-12-08", [f]);
    const rows = (await q(
      "select phrase from season_phrase_findings",
    )) as unknown as { phrase: string }[];
    expect(rows.map((r) => r.phrase)).toEqual(["splash pad"]);
    const monday = new Date();
    // Not a Monday: no email.
    const notMonday = new Date("2027-12-07T19:00:00Z");
    expect(await store.seasonPhrasesWeekly(notMonday)).toBe("not monday");
    // A Monday with nothing in the 7 days before it: none either.
    expect(
      await store.seasonPhrasesWeekly(new Date("2020-01-06T19:00:00Z")),
    ).toBe("nothing found");
    // The coming Monday (rows were found just now): one email.
    const d = new Date(monday);
    while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(19);
    expect(await store.seasonPhrasesWeekly(d)).toBe("sent");
  });
});
