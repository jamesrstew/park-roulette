import {
  composeMashup,
  type MashupRow,
  rowFacts,
  rowTags,
} from "@/lib/social/compose";
import { mashupCopy } from "@/lib/social/mashup";
import type { PostSpec } from "@/lib/social/model";

/**
 * For tests and the sample render: the week of December 14, 2026 (the
 * first pairing reel's week) and a park pairings carousel for its
 * Monday, composed as the server composes one (lib/social/store.ts
 * ensureMashup), from four coffee pairs by real Bend parks. The place
 * names and ids are made up for the fixture; one is long on purpose.
 */

export const PAIRING_WEEK = "2026-12-14";
export const PAIRING_DAY = "2026-12-14";
/** When the server made the carousel: Monday 5:00 am in Bend. */
export const CAROUSEL_MADE = new Date("2026-12-14T13:00:00Z");

const park = (
  slug: string,
  name: string,
  trait: string,
): Pick<
  MashupRow,
  "park" | "parkSlug" | "kind" | "label" | "sheltered" | "href" | "anchorIcon"
> & { trait: string } => ({
  park: name,
  parkSlug: slug,
  trait,
  kind: "park",
  label: "At the park",
  sheltered: false,
  href: `/parks/${slug}`,
  anchorIcon: "playground",
});

export function fixtureRows(): MashupRow[] {
  return [
    {
      place: "Thump Coffee",
      town: "Bend",
      apart: "6-minute walk",
      walk: true,
      placeId: "ChIJfixturePlace0001",
      site: null,
      ...park(
        "farewell-bend-park-bend",
        "Farewell Bend Park",
        "A playground themed on the city's lumber mill days",
      ),
    },
    {
      place: "Megaphone Coffee Company and Roastery",
      town: "Bend",
      apart: "Short drive",
      walk: false,
      placeId: "ChIJfixturePlace0002",
      site: null,
      ...park(
        "al-moody-park-bend",
        "Al Moody Park",
        "Tree-house play garden and a train engine for preschoolers",
      ),
    },
    {
      place: "Lone Pine Coffee Roasters",
      town: "Bend",
      apart: "4-minute walk",
      walk: true,
      placeId: "ChIJfixturePlace0003",
      site: null,
      ...park(
        "compass-park-bend",
        "Compass Park",
        "A Wildside zone where kids build their own forts",
      ),
    },
    {
      place: "Sparrow Bakery Northwest Crossing",
      town: "Bend",
      apart: "Short drive",
      walk: false,
      placeId: "ChIJfixturePlace0004",
      site: null,
      ...park(
        "canal-row-park-bend",
        "Canal Row Park",
        "A water trough kids can route, in a nature play area",
      ),
    },
  ];
}

/** The carousel as the server stores it (a queued social_posts row). */
export function fixtureCarousel(rows = fixtureRows(), variant = 0) {
  const month = 12;
  const facts = rowFacts(rows, { weather: null, shops: null });
  const copy = mashupCopy("coffee", facts, month, variant, PAIRING_DAY);
  const spec: PostSpec = composeMashup("coffee", rows, copy, {
    month,
    cycle: 1,
    dms: true,
    tags: rowTags(rows),
    variant,
    weather: null,
    shops: null,
    slotDate: PAIRING_DAY,
    opener: null,
  });
  return {
    id: 41,
    kind: "mashup",
    status: "queued",
    slotDate: PAIRING_DAY,
    createdAt: CAROUSEL_MADE,
    spec,
  };
}
