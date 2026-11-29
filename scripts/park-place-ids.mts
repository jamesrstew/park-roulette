/**
 * Find Google place ids for our parks (data/parks.json), once, so the
 * plans can read each park's familiarity (lib/familiarity.ts). Run by
 * hand, then review the diff before committing:
 *
 *   GOOGLE_PLACES_KEY=... pnpm exec tsx scripts/park-place-ids.mts --dry-run
 *   GOOGLE_PLACES_KEY=... pnpm exec tsx scripts/park-place-ids.mts
 *   GOOGLE_PLACES_KEY=... pnpm exec tsx scripts/park-place-ids.mts --venues
 *
 * For each park without a place_id: one Text Search for "<name>, <town>,
 * Oregon", biased to a circle around our point, asking only for
 * places.id, places.displayName and places.location (plus
 * places.formattedAddress with --venues). A match is kept only when it's
 * confident (lib/place-match.ts): a close name, within 300 m of our point,
 * inside Central Oregon, and the only such result. Only the place id is
 * written (Google lets us keep ids); Google's name and point are printed
 * for review and never saved. The rest are listed at the end.
 *
 * Billing (an assumption; check the Maps pricing page before a big run):
 * displayName and location put Text Search on the Text Search Pro SKU
 * (5,000 free a month; the IDs-only Essentials SKU is free but returns no
 * name or point, so nothing could be verified). 110 parks is 110
 * requests, well inside the free tier. --limit caps a run.
 *
 * Resume: parks that already have a place_id are skipped, and the file is
 * written after every match, so a stopped run picks up where it left off.
 * --redo looks again at every park. --venues does the same for the
 * catalog's Indoor pick venues (data/news-catalog.json), matching name,
 * town and street number, since we keep no point for them; venues
 * already found through data/indoor-places.json are skipped.
 *
 * Flags: --dry-run (write nothing), --limit N, --redo, --venues.
 */
import { readFileSync, writeFileSync } from "node:fs";
import * as prettier from "prettier";
import {
  type Candidate,
  matchPark,
  matchVenue,
  type Verdict,
} from "../src/lib/place-match";
import { venuePlaceId } from "../src/lib/place-ids";

const PARKS = "data/parks.json";
const CATALOG = "data/news-catalog.json";
const SEARCH = "https://places.googleapis.com/v1/places:searchText";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run") || args.includes("--dry");
const REDO = args.includes("--redo");
const VENUES = args.includes("--venues");
const limitAt = args.indexOf("--limit");
const LIMIT = limitAt >= 0 ? Number(args[limitAt + 1]) : Infinity;

const key = process.env.GOOGLE_PLACES_KEY;
if (!key) {
  console.error("GOOGLE_PLACES_KEY is not set.");
  process.exit(1);
}

type Raw = {
  id?: string;
  displayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
};

async function search(
  textQuery: string,
  near: { lat: number; lng: number } | null,
): Promise<Candidate[]> {
  const fields = ["places.id", "places.displayName", "places.location"];
  if (VENUES) fields.push("places.formattedAddress");
  const res = await fetch(SEARCH, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": key!,
      "x-goog-fieldmask": fields.join(","),
    },
    body: JSON.stringify({
      textQuery,
      pageSize: 5,
      ...(near
        ? {
            locationBias: {
              circle: {
                center: { latitude: near.lat, longitude: near.lng },
                radius: 1000,
              },
            },
          }
        : {
            locationBias: {
              rectangle: {
                low: { latitude: 43.4, longitude: -122.0 },
                high: { latitude: 44.9, longitude: -120.6 },
              },
            },
          }),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => null)) as {
    places?: Raw[];
    error?: { status?: string };
  } | null;
  if (!res.ok || !body || body.error)
    // The status only: never the request (it carries the key).
    throw new Error(
      `Text Search failed (${res.status} ${body?.error?.status ?? ""})`,
    );
  return (body.places ?? []).flatMap((p) =>
    p.id && p.displayName?.text
      ? [
          {
            id: p.id,
            name: p.displayName.text,
            lat: p.location?.latitude ?? null,
            lng: p.location?.longitude ?? null,
            address: p.formattedAddress ?? null,
          },
        ]
      : [],
  );
}

async function save(file: string, data: unknown) {
  if (DRY) return;
  const options = (await prettier.resolveConfig(file)) ?? {};
  writeFileSync(
    file,
    await prettier.format(JSON.stringify(data, null, 2), {
      ...options,
      filepath: file,
    }),
  );
}

/** The object with place_id right after `after` (or at the end). */
function withPlaceId<T extends Record<string, unknown>>(
  o: T,
  id: string,
  after: string,
): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "place_id") continue;
    out[k] = v;
    if (k === after) out.place_id = id;
  }
  if (!("place_id" in out)) out.place_id = id;
  return out as T;
}

const show = (v: Verdict) =>
  v.ok
    ? `${v.name}${v.meters != null ? `, ${Math.round(v.meters)} m` : ""}`
    : `${v.why}${v.best ? ` (nearest: ${v.best.name}${v.best.meters != null ? `, ${Math.round(v.best.meters)} m` : ""})` : ""}`;

type Park = {
  slug: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  place_id?: string;
  [k: string]: unknown;
};

async function parks() {
  const list = JSON.parse(readFileSync(PARKS, "utf8")) as Park[];
  const names = list.map((p) => p.name);
  const taken = new Map(
    list.filter((p) => p.place_id).map((p) => [p.place_id!, p.slug]),
  );
  const missed: string[] = [];
  let asked = 0;
  let found = 0;
  for (const [i, p] of list.entries()) {
    if (p.place_id && !REDO) continue;
    if (asked >= LIMIT) break;
    asked++;
    let v: Verdict;
    try {
      v = matchPark(p, await search(`${p.name}, ${p.city}, Oregon`, p), names);
    } catch (e) {
      console.log(`  ! ${p.slug}: ${(e as Error).message}`);
      missed.push(`${p.slug}: ${(e as Error).message}`);
      continue;
    }
    // One place id for two parks: neither is sure.
    if (v.ok && taken.has(v.id) && taken.get(v.id) !== p.slug)
      v = { ok: false, why: `same place as ${taken.get(v.id)}` };
    console.log(`  ${v.ok ? "+" : "?"} ${p.slug}: ${show(v)}`);
    if (!v.ok) {
      missed.push(`${p.slug}: ${show(v)}`);
      continue;
    }
    found++;
    taken.set(v.id, p.slug);
    list[i] = withPlaceId(p, v.id, "address" in p ? "address" : "lng");
    await save(PARKS, list);
  }
  return { asked, found, missed };
}

type CatalogVenue = {
  id: string;
  name: string;
  short_name: string;
  town: string;
  address: string | null;
  place_id?: string | null;
  [k: string]: unknown;
};

async function venues() {
  const catalog = JSON.parse(readFileSync(CATALOG, "utf8")) as {
    venues: CatalogVenue[];
  };
  const missed: string[] = [];
  let asked = 0;
  let found = 0;
  for (const [i, v] of catalog.venues.entries()) {
    if (!REDO && (v.place_id || venuePlaceId(v))) continue;
    if (asked >= LIMIT) break;
    asked++;
    let verdict: Verdict;
    try {
      verdict = matchVenue(
        v,
        await search(`${v.name}, ${v.address ?? `${v.town}, Oregon`}`, null),
      );
    } catch (e) {
      missed.push(`${v.id}: ${(e as Error).message}`);
      continue;
    }
    console.log(`  ${verdict.ok ? "+" : "?"} ${v.id}: ${show(verdict)}`);
    if (!verdict.ok) {
      missed.push(`${v.id}: ${show(verdict)}`);
      continue;
    }
    found++;
    catalog.venues[i] = withPlaceId(
      v,
      verdict.id,
      "note" in v ? "note" : "address",
    );
    await save(CATALOG, catalog);
  }
  return { asked, found, missed };
}

console.log(
  `${DRY ? "[dry run] " : ""}Finding place ids for ${VENUES ? "catalog venues" : "parks"}${REDO ? " (all again)" : ""}`,
);
const r = VENUES ? await venues() : await parks();
console.log(
  `\n${r.asked} searched, ${r.found} confident${DRY ? " (nothing written)" : " (written)"}, ${r.missed.length} left without an id:`,
);
for (const m of r.missed) console.log(`  - ${m}`);
if (r.missed.length)
  console.log(
    "\nLeft out on purpose: add an id by hand only after checking it on Google Maps. A missing id only means that place's familiarity is unknown.",
  );
