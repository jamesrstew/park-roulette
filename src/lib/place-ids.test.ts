import { describe, expect, it } from "vitest";
import parks from "../../data/parks.json";
import catalog from "../../data/news-catalog.json";
import profiles from "../../data/park-profiles.json";
import { venuePlaceId } from "./place-ids";

const list = parks as { slug: string; place_id?: string }[];
const ids = list.flatMap((p) => (p.place_id ? [p] : []));

describe("park place ids (data/parks.json)", () => {
  it("are Google place ids, one park each", () => {
    for (const p of ids) expect(p.place_id, p.slug).toMatch(/^ChIJ[\w-]+$/);
    const seen = new Map<string, string>();
    for (const p of ids) {
      expect(seen.get(p.place_id!), `${p.slug} shares an id`).toBeUndefined();
      seen.set(p.place_id!, p.slug);
    }
  });

  // The reels read park-profiles.json; the newsletter and social read
  // parks.json. Where both have an id, it's the same place.
  it("agree with data/park-profiles.json", () => {
    const prof = profiles as Record<string, { place_id?: string | null }>;
    for (const p of ids) {
      const other = prof[p.slug]?.place_id;
      if (other) expect(other, p.slug).toBe(p.place_id);
    }
  });
});

describe("venue place ids (data/news-catalog.json)", () => {
  it("are Google place ids, one place each, and agree with indoor-places.json", () => {
    const venues = catalog.venues as {
      id: string;
      name: string;
      town: string;
      place_id?: string | null;
    }[];
    const parkIds = new Set(ids.map((p) => p.place_id));
    const seen = new Map<string, string>();
    for (const v of venues) {
      if (!v.place_id) continue;
      expect(v.place_id, v.id).toMatch(/^ChIJ[\w-]+$/);
      expect(seen.get(v.place_id), `${v.id} shares an id`).toBeUndefined();
      expect(parkIds.has(v.place_id), `${v.id} has a park's id`).toBe(false);
      seen.set(v.place_id, v.id);
      const derived = venuePlaceId({ ...v, place_id: null });
      if (derived) expect(derived, v.id).toBe(v.place_id);
    }
  });
});
