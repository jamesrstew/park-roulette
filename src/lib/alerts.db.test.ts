import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The alert throttle against a real (local) Postgres: an hour over budget
 * holds ordinary alerts back, never a priority one (Bend family news's
 * preview, James's veto), and a priority alert only counts as sent when
 * Resend took it. Opt-in: set TEST_DATABASE_URL.
 */
const URL_ = process.env.TEST_DATABASE_URL ?? "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const KEYS = "('_hour', 'test:a', 'test:b', 'test:c')";

describe.skipIf(!local)("alerts, against Postgres", () => {
  let sendAlert: typeof import("./alerts").sendAlert;
  let q: (s: string) => Promise<unknown>;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    ({ sendAlert } = await import("./alerts"));
    const { db } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    q = (s) => db.execute(sql.raw(s));
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    delete process.env.RESEND_API_KEY;
    await q(`delete from alert_log where key in ${KEYS}`);
  });

  it("an hour over budget holds ordinary alerts, never a priority one", async () => {
    process.env.RESEND_API_KEY = "test";
    vi.stubGlobal("fetch", async () => Response.json({ id: "email" }));
    await q(`delete from alert_log where key in ${KEYS}`);
    await q(
      "insert into alert_log (key, sent_at, suppressed) values ('_hour', now(), 99)",
    );
    const a = { subject: "x", text: "y", everyMinutes: 60 };
    expect(await sendAlert({ ...a, key: "test:a" })).toBe("suppressed");
    expect(await sendAlert({ ...a, key: "test:b", priority: true })).toBe(
      "sent",
    );
    // Still once per key per window.
    expect(await sendAlert({ ...a, key: "test:b", priority: true })).toBe(
      "suppressed",
    );
  });

  it("with no Resend key, a priority alert is never counted as sent", async () => {
    delete process.env.RESEND_API_KEY;
    await q(`delete from alert_log where key in ${KEYS}`);
    const a = { subject: "x", text: "y", everyMinutes: 60 };
    expect(await sendAlert({ ...a, key: "test:c", priority: true })).toBe(
      "failed",
    );
    // An ordinary one is logged, and that's all it needs.
    expect(await sendAlert({ ...a, key: "test:a" })).toBe("sent");
  });
});
