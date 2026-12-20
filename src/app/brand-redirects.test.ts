import { describe, expect, it } from "vitest";
import config from "../../next.config";

const BRAND_HOSTS = [
  "bendplaypassport\\.com",
  "www\\.bendplaypassport\\.com",
  "bendplaygroundpassport\\.com",
  "www\\.bendplaygroundpassport\\.com",
];

/** Bend Play Passport's domains are front doors to parkroulette.quest. */
describe("the brand domains' redirects", () => {
  it("send the bare domain to the scoop and any path to the same path, tagged from=bpp, never cached", async () => {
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
        .map(({ source, destination, permanent, missing }) => ({
          source,
          destination,
          permanent,
          missing,
        }));
      const site = "https://parkroulette.quest";
      const untagged = [{ type: "query", key: "from" }];
      expect(rules).toEqual([
        {
          source: "/ig",
          destination: `${site}/ig`,
          permanent: false,
          missing: undefined,
        },
        {
          source: "/",
          destination: `${site}/news?from=bpp`,
          permanent: false,
          missing: untagged,
        },
        {
          source: "/",
          destination: `${site}/news`,
          permanent: false,
          missing: undefined,
        },
        {
          source: "/social",
          destination: `${site}/social?from=ig`,
          permanent: false,
          missing: untagged,
        },
        {
          source: "/:path+",
          destination: `${site}/:path+?from=bpp`,
          permanent: false,
          missing: untagged,
        },
        {
          source: "/:path+",
          destination: `${site}/:path+`,
          permanent: false,
          missing: undefined,
        },
      ]);
    }
    // The site's own host is never redirected.
    expect(
      all.some((r) => r.has?.some((h) => /parkroulette/.test(String(h.value)))),
    ).toBe(false);
  });
});
