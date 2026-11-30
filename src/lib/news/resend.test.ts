import { afterEach, describe, expect, it, vi } from "vitest";
import { sendOne } from "./resend";

const email = {
  from: "a@example.com",
  to: ["b@example.com"],
  subject: "Hi",
  html: "<p>Hi</p>",
  text: "Hi",
};

describe("RESEND_FAKE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("logs instead of calling Resend", async () => {
    vi.stubEnv("RESEND_API_KEY", "stub");
    vi.stubEnv("RESEND_FAKE", "1");
    vi.stubEnv("VERCEL", "");
    const fetchImpl = vi.fn();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await sendOne(email, undefined, fetchImpl as never);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, logged: true });
  });

  it("is ignored on Vercel", async () => {
    vi.stubEnv("RESEND_API_KEY", "stub");
    vi.stubEnv("RESEND_FAKE", "1");
    vi.stubEnv("VERCEL", "1");
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: "x" }), { status: 200 }),
    );
    await sendOne(email, undefined, fetchImpl as never);
    expect(fetchImpl).toHaveBeenCalled();
  });
});
