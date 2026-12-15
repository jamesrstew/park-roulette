import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import parksJson from "../../data/parks.json";
import { buildGuide, type GuidePark } from "./guides";
import {
  glanceFor,
  oneLinerFor,
  oneLinerIn,
  planProfile,
  postKinds,
  postTraits,
  postTraitsIn,
  PROFILES,
} from "./park-profiles";
import { anchorFacts } from "./reels/pairing-lines";
import { parkCandidates, type ParkRow } from "./reels/draft";
import { mashupPark, parkLine } from "./social/mashup";
import { fitWords } from "./weekend-pick";

/**
 * Season golden: what every recommending surface says, for each month of
 * 2027, over a sample of parks. Written from main before the season model
 * (src/lib/season.ts) moved the month sets, so any change here is a change
 * in what we recommend. Regenerate with UPDATE_SEASON_GOLDEN=1 only when
 * the change is meant.
 */

const FILE = join(__dirname, "__fixtures__", "season-golden.json");

const SAMPLE = [
  "harmon-park-bend",
  "al-moody-park-bend",
  "alpenglow-park-bend",
  "stone-creek-park-bend",
  "canal-row-park-bend",
  "farewell-bend-park-bend",
  "goodrich-pasture-park-bend",
  "pine-nursery-park-bend",
  "ponderosa-park-bend",
  "juniper-park-bend",
  "big-sky-park-and-luke-damon-sports-complex-bend",
  "blakely-park-bend",
  "skyline-sports-complex-bend",
  "stryker-park-prineville",
  "sahalee-park-madras",
  "crooked-river-park-prineville",
  "harwood-park-prineville",
];

type Row = ParkRow & { lat: number; lng: number };
const PARKS = (parksJson as unknown as Row[]).filter((p) =>
  SAMPLE.includes(p.slug),
);

/** Every feature fitWords knows, and a few real mixes. */
const FIT_INPUTS: string[][] = [
  [
    "toddler_area",
    "fenced",
    "splash_pad",
    "baby_swings",
    "swings",
    "great_slides",
    "slides",
    "zipline",
    "spinny",
    "climbing",
    "sandbox",
    "accessible",
    "sports_courts",
    "picnic",
    "shade",
    "restrooms",
    "trail",
  ],
  ["splash_pad", "shade", "restrooms"],
  ["swings", "shade", "restrooms", "picnic"],
];

const guidePark = (p: Row, i: number): GuidePark => ({
  id: i + 1,
  slug: p.slug,
  name: p.name,
  city: p.city,
  lat: p.lat,
  lng: p.lng,
  play: p.play as GuidePark["play"],
  status: "active",
  features: p.features as GuidePark["features"],
  reports: {},
  avgTenths: null,
  reviewCount: 0,
  updated: "2026-11-01",
});

function month(m: number) {
  const day = `2027-${String(m).padStart(2, "0")}-15`;
  const now = new Date(`${day}T19:00:00Z`);
  const parks = Object.fromEntries(
    PARKS.map((p) => {
      const prof = PROFILES.get(p.slug);
      const line = parkLine(prof, m);
      return [
        p.slug,
        {
          postTraits: postTraits(prof, m).map((t) => ({
            text: t.text,
            kind: t.kind,
            keys: t.keys,
            season: t.season ?? null,
          })),
          postKinds: postKinds(prof, m),
          oneLiner: oneLinerFor(prof, m),
          glance: glanceFor(prof, m),
          planProfile: planProfile(prof, m),
          parkLine: line,
          mashupPark: mashupPark(
            {
              ...p,
              approved: true,
              status: "active",
            },
            prof,
            m,
            { closed: false, noPick: false, cooling: false },
          ),
          // The Instagram plan's park entry (social/store.ts socialPlan).
          igPlan: {
            features: p.features,
            signature: oneLinerIn(prof, [m]),
            traits: postTraitsIn(prof, [m]).map((t) => ({
              text: t.text,
              keys: t.keys,
              kind: t.kind,
            })),
          },
          anchorFacts: anchorFacts(
            { kind: "park", parkSlug: p.slug, trait: line?.text ?? "" },
            m,
            now,
          ),
        },
      ];
    }),
  );
  const guideInput = {
    parks: PARKS.map(guidePark),
    profiles: PROFILES,
    events: [],
    venues: [],
    now,
    townHref: (c: string) => `/towns/${c.toLowerCase()}`,
  };
  return {
    parks,
    fitWords: FIT_INPUTS.map((f) => fitWords(f, m)),
    top5: parkCandidates(PARKS, PROFILES, m),
    guides: {
      sledding: buildGuide("sledding-hills-bend", guideInput),
      splash: buildGuide("splash-pads-bend", guideInput),
    },
  };
}

const snapshot = () =>
  Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`2027-${i + 1}`, month(i + 1)]),
  );

/** One line per park (or section) per month, so a diff names what moved. */
function lines(got: Record<string, ReturnType<typeof month>>): string {
  const out = ["{"];
  const months = Object.entries(got);
  months.forEach(([k, v], i) => {
    out.push(`${JSON.stringify(k)}: {`, '"parks": {');
    const parks = Object.entries(v.parks);
    parks.forEach(([slug, x], j) =>
      out.push(
        `${JSON.stringify(slug)}: ${JSON.stringify(x)}${j < parks.length - 1 ? "," : ""}`,
      ),
    );
    out.push("},");
    out.push(`"fitWords": ${JSON.stringify(v.fitWords)},`);
    out.push(`"top5": ${JSON.stringify(v.top5)},`);
    out.push(`"guides": ${JSON.stringify(v.guides)}`);
    out.push(i < months.length - 1 ? "}," : "}");
  });
  out.push("}");
  return out.join("\n") + "\n";
}

describe("season golden (no change in what we recommend)", () => {
  it("matches the snapshot written from main, month by month", () => {
    const got = JSON.parse(JSON.stringify(snapshot()));
    if (process.env.UPDATE_SEASON_GOLDEN === "1")
      writeFileSync(FILE, lines(got));
    const want = JSON.parse(readFileSync(FILE, "utf8"));
    for (const k of Object.keys(want)) expect(got[k], k).toEqual(want[k]);
    expect(Object.keys(got)).toEqual(Object.keys(want));
  });
});
