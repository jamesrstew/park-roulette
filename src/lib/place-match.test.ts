import { describe, expect, it } from "vitest";
import {
  matchPark,
  matchVenue,
  nameVariants,
  sameName,
  VENUE_HARMLESS,
} from "./place-match";

const pine = { name: "Pine Nursery Park", lat: 44.0776, lng: -121.2701 };
/** A park-typed point about `m` meters north of ours. */
const north = (p: { lat: number; lng: number }, m: number) => ({
  lat: p.lat + m / 111_320,
  lng: p.lng,
  type: "park",
});

describe("names", () => {
  it("the same distinctive words, or harmless extras on Google's side", () => {
    expect(sameName("Pine Nursery Park", "Pine Nursery Park")).toBe(true);
    expect(sameName("Pine Nursery Park", "Pine Nursery Park Bend")).toBe(true);
    expect(sameName("Lewis & Clark Park", "Lewis and Clark Park")).toBe(true);
    expect(sameName("Miller's Landing Park", "Millers Landing Park")).toBe(
      true,
    );
  });

  it("a numeral or another word is another place", () => {
    expect(sameName("Hillside Park", "Hillside Park II")).toBe(false);
    expect(sameName("Pine Nursery Park", "Pine Nursery Dog Park")).toBe(false);
    expect(sameName("Pine Nursery Park", "Pine Park")).toBe(false);
  });

  it("for a park, a community center, playground or trailhead is another place", () => {
    expect(sameName("Larkspur Park", "Larkspur Community Center")).toBe(false);
    expect(sameName("Larkspur Park", "Larkspur Park Playground")).toBe(false);
    expect(sameName("Shevlin Park", "Shevlin Park Trailhead")).toBe(false);
    // A venue may carry them: it's the same building.
    expect(
      sameName(
        "Central Library",
        "Deschutes Public Library Central",
        VENUE_HARMLESS,
      ),
    ).toBe(true);
  });

  it("tries the part before an ampersand or a parenthetical", () => {
    expect(nameVariants("Drake Park & Mirror Pond")).toContain("Drake Park");
    expect(
      nameVariants(
        "Central Library (Deschutes Public Library)",
        "Central Library",
      ),
    ).toContain("Central Library");
  });
});

describe("a park match", () => {
  it("keeps a close name within 300 m", () => {
    const v = matchPark(pine, [
      { id: "A", name: "Pine Nursery Park", ...north(pine, 120) },
    ]);
    expect(v).toMatchObject({ ok: true, id: "A" });
  });

  it("refuses one too far away, or outside Central Oregon", () => {
    expect(
      matchPark(pine, [
        { id: "A", name: "Pine Nursery Park", ...north(pine, 450) },
      ]).ok,
    ).toBe(false);
    const away = {
      name: "Pine Nursery Park",
      lat: 45.5,
      lng: -122.6,
      type: "park",
    };
    expect(matchPark(away, [{ id: "A", ...away }]).ok).toBe(false);
  });

  it("refuses a different name at the same spot, and one with no point", () => {
    expect(
      matchPark(pine, [
        { id: "A", name: "Pine Nursery Pond", lat: pine.lat, lng: pine.lng },
      ]).ok,
    ).toBe(false);
    expect(
      matchPark(pine, [
        { id: "A", name: "Pine Nursery Park", lat: null, lng: null },
      ]).ok,
    ).toBe(false);
  });

  it("two different places that both fit is ambiguous", () => {
    const v = matchPark(pine, [
      { id: "A", name: "Pine Nursery Park", ...north(pine, 50) },
      { id: "B", name: "Pine Nursery Park Bend", ...north(pine, 80) },
    ]);
    expect(v).toMatchObject({ ok: false, why: "ambiguous" });
  });

  it("a result that is exactly another of our parks isn't this one", () => {
    const hill = {
      name: "Hillside Park",
      lat: 44.06,
      lng: -121.33,
      type: "park",
    };
    const v = matchPark(
      { name: "Hillside Park II", lat: 44.06, lng: -121.33 },
      [{ id: "A", ...hill }],
      ["Hillside Park", "Hillside Park II"],
    );
    expect(v.ok).toBe(false);
  });

  it("needs a park-like type from Google", () => {
    const at = north(pine, 40);
    for (const type of [null, "community_center", "school", "restaurant"])
      expect(
        matchPark(pine, [{ id: "A", name: "Pine Nursery Park", ...at, type }])
          .ok,
      ).toBe(false);
    for (const type of ["park", "playground", "dog_park"])
      expect(
        matchPark(pine, [{ id: "A", name: "Pine Nursery Park", ...at, type }])
          .ok,
      ).toBe(true);
  });

  it("no results says so", () => {
    expect(matchPark(pine, [])).toMatchObject({
      ok: false,
      why: "no results",
    });
  });
});

describe("a venue match (no point of ours)", () => {
  const museum = {
    name: "High Desert Museum",
    short_name: "High Desert Museum",
    town: "Bend",
    address: "59800 South Highway 97, Bend, OR 97702",
  };
  const at = { lat: 43.966, lng: -121.342 };

  it("needs the name, the town and our street number", () => {
    expect(
      matchVenue(museum, [
        {
          id: "A",
          name: "High Desert Museum",
          ...at,
          address: "59800 US-97, Bend, OR 97702, USA",
        },
      ]),
    ).toMatchObject({ ok: true, id: "A" });
    expect(
      matchVenue(museum, [
        {
          id: "A",
          name: "High Desert Museum",
          ...at,
          address: "123 Other St, Bend, OR 97702, USA",
        },
      ]).ok,
    ).toBe(false);
    expect(
      matchVenue(museum, [
        {
          id: "A",
          name: "High Desert Museum",
          ...at,
          address: "59800 US-97, Redmond, OR 97756, USA",
        },
      ]).ok,
    ).toBe(false);
  });
});
