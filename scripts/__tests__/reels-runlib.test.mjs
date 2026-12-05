import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * The scheduled reels run's clock and "done today?" rules
 * (scripts/reels/runlib.sh), run in bash as run.sh sources them.
 */
const LIB = join(import.meta.dirname, "../reels/runlib.sh");

/** Runs one bash line with runlib sourced: its stdout and exit code. */
function sh(line, env = {}) {
  try {
    const out = execFileSync("bash", ["-c", `. "${LIB}"; ${line}`], {
      env: { ...process.env, ...env },
      encoding: "utf8",
    });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: String(e.stdout ?? "") };
  }
}
const at = (day, hhmm) => ({ RUNLIB_DAY: String(day), RUNLIB_HHMM: hhmm });

describe("pairing_too_late", () => {
  it("lets Wednesday morning through, and stops from 6 pm Wednesday on", () => {
    expect(sh("pairing_too_late", at(3, "0637")).code).toBe(1);
    expect(sh("pairing_too_late", at(3, "1037")).code).toBe(1);
    expect(sh("pairing_too_late", at(3, "1759")).code).toBe(1);
    expect(sh("pairing_too_late", at(3, "1800")).code).toBe(0);
    expect(sh("pairing_too_late", at(4, "0537")).code).toBe(0);
    expect(sh("pairing_too_late", at(7, "1200")).code).toBe(0);
    // Earlier in the week: not late (there's just no carousel yet).
    expect(sh("pairing_too_late", at(1, "0900")).code).toBe(1);
  });
  it("reads 08 and 09 as hours, not octal", () => {
    expect(sh("pairing_too_late", at(3, "0809")).code).toBe(1);
  });
});

describe("too_late (the list reel)", () => {
  it("stops from 9:45 pm Thursday on", () => {
    expect(sh("too_late", at(4, "2144")).code).toBe(1);
    expect(sh("too_late", at(4, "2145")).code).toBe(0);
    expect(sh("too_late", at(5, "0600")).code).toBe(0);
    expect(sh("too_late", at(3, "2300")).code).toBe(1);
  });
});

describe("finished_today and the waiting status", () => {
  const data = mkdtempSync(join(tmpdir(), "runlib-"));
  afterAll(() => rmSync(data, { recursive: true, force: true }));
  const status = (s, day = "2026-12-16") =>
    writeFileSync(
      join(data, "status-pairing.json"),
      JSON.stringify({ status: s, mode: "pairing", day }),
    );
  const done = (env = {}) =>
    sh("finished_today", {
      MODE: "pairing",
      DRY: "0",
      DATA: data,
      TODAY: "2026-12-16",
      ...env,
    }).code === 0;

  it("a pairing run with no carousel yet waits, so the backup looks again", () => {
    expect(sh("pairing_status null").out).toBe("waiting");
    expect(sh("pairing_status queued").out).toBe("ok");
    expect(sh("pairing_status skipped").out).toBe("ok");
    status("waiting");
    expect(done()).toBe(false);
  });

  it("a run that finished today stops the backup; yesterday's or a failure doesn't", () => {
    status("ok");
    expect(done()).toBe(true);
    expect(done({ DRY: "1" })).toBe(false);
    expect(done({ MODE: "daily" })).toBe(false);
    status("ok", "2026-12-02");
    expect(done()).toBe(false);
    status("failed");
    expect(done()).toBe(false);
  });
});
