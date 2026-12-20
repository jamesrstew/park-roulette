import { describe, expect, it } from "vitest";
import config from "../../next.config";

/** Bend Play Passport's domains are front doors to parkroulette.quest. */
describe("the brand domains' redirects", () => {
  it("send the bare domain to the scoop and any path to the same path, never cached", async () => {
    const all = await config.redirects!();
    const brand = all.filter((r) =>
      r.has?.some((h) => h.type === "host" && /bendplay/.test(String(h.value))),
    );
    // Four hosts (with and without www), two rules each.
    expect(brand).toHaveLength(8);
    for (const r of brand) {
      expect(r.permanent).toBe(false);
      expect(r.destination).toMatch(/^https:\/\/parkroulette\.quest\//);
    }
    const root = brand.filter((r) => r.source === "/");
    expect(root.map((r) => r.destination)).toEqual(
      Array(4).fill("https://parkroulette.quest/news"),
    );
    // Hosts are matched exactly (dots escaped), never parkroulette.quest.
    const hosts = brand.map((r) => String(r.has![0].value));
    expect(hosts).toContain("bendplaypassport\\.com");
    expect(hosts.some((h) => /parkroulette/.test(h))).toBe(false);
    // The site's own host is never redirected.
    expect(
      all.some((r) => r.has?.some((h) => /parkroulette/.test(String(h.value)))),
    ).toBe(false);
  });
});
