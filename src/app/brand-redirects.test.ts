import { describe, expect, it } from "vitest";
import config from "../../next.config";
import { OLD_IG_HANDLE } from "@/lib/brand";

const BRAND_HOSTS = [
  "bendplaypassport\\.com",
  "www\\.bendplaypassport\\.com",
  "bendplaygroundpassport\\.com",
  "www\\.bendplaygroundpassport\\.com",
];

/** Bend Play Passport's domains are front doors to parkroulette.quest. */
describe("the brand domains' redirects", () => {
  it("send the bare domain to the scoop and any path to the same path, never cached", async () => {
    const all = await config.redirects!();
    const brand = all.filter((r) =>
      r.has?.some((h) => h.type === "host" && /bendplay/.test(String(h.value))),
    );
    // Exactly these hosts, dots escaped (Next anchors the value as a regex).
    expect([...new Set(brand.map((r) => String(r.has![0].value)))]).toEqual(
      BRAND_HOSTS,
    );
    for (const host of BRAND_HOSTS) {
      const rules = brand
        .filter((r) => r.has![0].value === host)
        .map(({ source, destination, permanent }) => ({
          source,
          destination,
          permanent,
        }));
      expect(rules).toEqual([
        {
          source: "/",
          destination: "https://parkroulette.quest/news",
          permanent: false,
        },
        {
          source: "/:path+",
          destination: "https://parkroulette.quest/:path+",
          permanent: false,
        },
      ]);
    }
    // The site's own host is never redirected.
    expect(
      all.some((r) => r.has?.some((h) => /parkroulette/.test(String(h.value)))),
    ).toBe(false);
  });

  it("knows the old handle, kept as a placeholder", () => {
    expect(OLD_IG_HANDLE).toBe("@park_roulette");
  });
});
