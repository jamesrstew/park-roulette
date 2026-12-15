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
import { EVERGREEN, featureDraw } from "./season";

/**
 * Season golden: what every recommending surface says, for each month of
 * 2027, over a sample of parks. Written from main before the season model
 * (src/lib/season.ts) moved the month sets, so any change here is a change
 * in what we recommend. Regenerate with UPDATE_SEASON_GOLDEN=1 only when
 * the change is meant.
 */

const FILE = join(__dirname, "__fixtures__", "season-golden.json");
const FILE_ON = join(__dirname, "__fixtures__", "season-golden-on.json");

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

/** A month's surfaces; `on`: with season draws on (the month's own). */
function month(m: number, on = false) {
  const day = `2027-${String(m).padStart(2, "0")}-15`;
  const now = new Date(`${day}T19:00:00Z`);
  const draws = on ? [m] : undefined;
  const parks = Object.fromEntries(
    PARKS.map((p) => {
      const prof = PROFILES.get(p.slug);
      const line = parkLine(prof, m, draws);
      // An evergreen reel card's line (draws on): an all-year draw or none.
      const card = on ? (parkLine(prof, m, EVERGREEN)?.text ?? "") : line?.text;
      return [
        p.slug,
        {
          postTraits: postTraits(prof, m, draws).map((t) => ({
            text: t.text,
            kind: t.kind,
            keys: t.keys,
            season: t.season ?? null,
          })),
          postKinds: postKinds(prof, m, draws),
          oneLiner: oneLinerFor(prof, m, draws),
          glance: glanceFor(prof, m),
          planProfile: planProfile(prof, m, draws),
          parkLine: line,
          mashupPark: mashupPark(
            {
              ...p,
              approved: true,
              status: "active",
            },
            prof,
            m,
            { closed: false, noPick: false, cooling: false, draws },
          ),
          // The Instagram plan's park entry (social/store.ts socialPlan).
          igPlan: {
            features: p.features.filter((f) =>
              featureDraw(f, draws, prof?.traits),
            ),
            signature: oneLinerIn(prof, [m], draws),
            traits: postTraitsIn(prof, [m], draws).map((t) => ({
              text: t.text,
              keys: t.keys,
              kind: t.kind,
            })),
          },
          anchorFacts: anchorFacts(
            { kind: "park", parkSlug: p.slug, trait: card ?? "" },
            m,
            now,
            { evergreen: on },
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
    fitWords: FIT_INPUTS.map((f) =>
      fitWords(f, m, on ? (x) => featureDraw(x, draws) : undefined),
    ),
    top5: parkCandidates(PARKS, PROFILES, m, draws),
    guides: {
      sledding: buildGuide("sledding-hills-bend", guideInput),
      splash: buildGuide("splash-pads-bend", guideInput),
    },
  };
}

const snapshot = (on = false) =>
  Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`2027-${i + 1}`, month(i + 1, on)]),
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

function matches(file: string, on: boolean) {
  const got = JSON.parse(JSON.stringify(snapshot(on)));
  if (process.env.UPDATE_SEASON_GOLDEN === "1") writeFileSync(file, lines(got));
  const want = JSON.parse(readFileSync(file, "utf8"));
  for (const k of Object.keys(want)) expect(got[k], k).toEqual(want[k]);
  expect(Object.keys(got)).toEqual(Object.keys(want));
}

describe("season golden (no change in what we recommend)", () => {
  it("matches the snapshot written from main, month by month (draws off)", () => {
    matches(FILE, false);
  });

  it("pins what season draws change, month by month (draws on)", () => {
    matches(FILE_ON, true);
  });
});
