import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The season phrase check's records against a real (local) Postgres: a
 * draft's findings are kept once (a check, then a hand-in that still has
 * them), a failed write never throws, Monday's email counts both, and the
 * refuse setting starts off. Opt-in: set TEST_DATABASE_URL.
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
    await q("delete from alert_log where key like 'season:phrases%'");
  });
  afterAll(async () => {
    await q("delete from season_phrase_findings");
    await q(
      "update news_settings set season_phrases_refuse = false where id = 1",
    );
  });

  const rows = async () =>
    (await q(
      "select phrase, handed_in from season_phrase_findings order by id",
    )) as unknown as { phrase: string; handed_in: boolean }[];

  it("starts warn-only", async () => {
    expect(await store.getSeasonPhrasesRefuse()).toBe(false);
  });

  it("keeps a phrase once per draft: seen at a check, then still in the hand-in", async () => {
    const f = {
      phrase: "Splash Pad",
      message: 'unpack: "splash pad" sells ...',
    };
    await store.recordPhraseFindings("unpack", "2027-12-08", [f], {
      handedIn: false,
    });
    await store.recordPhraseFindings("unpack", "2027-12-08", [f], {
      handedIn: false,
    });
    expect(await rows()).toEqual([{ phrase: "splash pad", handed_in: false }]);
    await store.recordPhraseFindings("unpack", "2027-12-08", [f], {
      handedIn: true,
    });
    // A later check doesn't undo the hand-in.
    await store.recordPhraseFindings("unpack", "2027-12-08", [f], {
      handedIn: false,
    });
    expect(await rows()).toEqual([{ phrase: "splash pad", handed_in: true }]);
  });

  it("never throws when the write fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      store.recordPhraseFindings(
        "unpack",
        "not-a-day",
        [{ phrase: "x", message: "y" }],
        { handedIn: true },
      ),
    ).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("emails the week's on Monday, with both counts", async () => {
    await store.recordPhraseFindings(
      "at_home",
      "2027-12-11",
      [{ phrase: "sprinklers", message: 'at home: "sprinklers" sells ...' }],
      { handedIn: false },
    );
    expect(
      await store.seasonPhrasesWeekly(new Date("2027-12-07T19:00:00Z")),
    ).toBe("not monday");
    expect(
      await store.seasonPhrasesWeekly(new Date("2020-01-06T19:00:00Z")),
    ).toBe("nothing found");
    // The first Monday, 11 am in Bend, after the rows were found.
    const now = new Date();
    const d = new Date(now);
    d.setUTCHours(19, 0, 0, 0);
    while (d <= now || d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
    // A priority email: it counts as sent only when Resend takes it.
    process.env.RESEND_API_KEY = "test";
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      sent.push(String(init.body));
      return Response.json({ id: "email" });
    });
    try {
      expect(await store.seasonPhrasesWeekly(d)).toBe("sent");
    } finally {
      vi.unstubAllGlobals();
      delete process.env.RESEND_API_KEY;
    }
    expect(sent.join(" ")).toMatch(/2 flagged, 1 still in a hand-in/);
  });

  it("reads an issue report's season findings", () => {
    expect(
      store.seasonFindings({
        warnings: [
          {
            rule: "season",
            path: "wheel_pick",
            message: 'wheel_pick: "splash pad" sells a splash pad',
          },
          { rule: "style", path: "hello", message: "x" },
        ],
        errors: [],
      }),
    ).toEqual([
      {
        phrase: "splash pad",
        message: 'wheel_pick: "splash pad" sells a splash pad',
      },
    ]);
  });
});
