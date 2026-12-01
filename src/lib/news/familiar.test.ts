import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "./plan-types";

vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    {
      get() {
        throw new Error("the database must not be touched");
      },
    },
  ),
}));

const stored: { plan: Plan | null; writes: Plan[] } = {
  plan: null,
  writes: [],
};
vi.mock("./data", async (orig) => ({
  ...(await orig<typeof import("./data")>()),
  getStoredPlan: async () => stored.plan,
  storePlan: async (p: Plan) => {
    stored.writes.push(p);
  },
}));
vi.mock("./lessons-store", () => ({ planLessons: async () => [] }));
const familiarity = vi.hoisted(() => ({
  impl: async (
    places: { ref: string }[],
  ): Promise<{ tiers: Map<string, string | null>; status: string }> => ({
    tiers: new Map(places.map((p) => [p.ref, "staple"])),
    status: "ok",
  }),
}));
vi.mock("@/lib/familiarity-data", () => ({
  familiarityFor: (places: { ref: string }[]) => familiarity.impl(places),
}));

const { getPlan } = await import("./plan");
const { planPlaces, storablePlan, issuePlaces, PLAN_PLACES_MAX } =
  await import("./familiar");
const { CATALOG } = await import("./catalog");

const DATE = "2026-12-03";

function plan(over: Partial<Plan> = {}): Plan {
  return {
    issue_date: DATE,
    generated_at: "2026-12-03T12:00:00Z",
    calendar: { skip: null, holidays: [], breaks: [], dst: null, season: null },
    weather: { ok: true, source: "t", days: [], bad_days: [], labels: [] },
    wheel_pick: {
      slug: "pine-nursery-park-bend",
      name: "Pine Nursery Park",
      city: "Bend",
      url: "https://parkroulette.quest/parks/pine-nursery-park-bend",
      features: [],
      reasons: [],
      eligible_count: 10,
      photo: null,
    },
    plan_b: { mode: "window", relaxed_to_weeks: null, venues: [], tips: [] },
    deltas: { since: null, changes: [] },
    cooldowns: {} as Plan["cooldowns"],
    challenges: [],
    event_series: [],
    seasonal_defaults: [],
    rules: {},
    ...over,
  } as Plan;
}

const event = (over: Record<string, unknown>) =>
  ({
    slug: "e",
    title: "E",
    days: [],
    dates: [],
    weekend: true,
    setting: null,
    ages: [],
    ages_text: null,
    cost: null,
    free: false,
    venue: "Somewhere",
    town: "Bend",
    park: null,
    url: "https://example.org",
    evidence: { url: "https://example.org", quote: "q" },
    ...over,
  }) as NonNullable<Plan["events"]>[number];

beforeEach(() => {
  stored.plan = null;
  stored.writes = [];
});

describe("the places a plan offers", () => {
  it("the Wheel Pick, the weekend's events at a park or venue, then Indoor pick venues", () => {
    const p = plan({
      events: [
        event({
          slug: "a",
          park: "farewell-bend-park-bend",
          venue: "Drake Park",
        }),
        event({ slug: "b", venue: "High Desert Museum" }),
        event({ slug: "c", venue: "Someone's backyard" }),
        event({ slug: "d", weekend: false, venue: "Bend Rock Gym" }),
      ],
      indoor: {
        open: true,
        for_day: "2026-12-05",
        hazards: [],
        relaxed_to_weeks: null,
        repeat: false,
        short: false,
        venues: ["venue-central-library", "venue-juniper-swim-fitness"].map(
          (id) => ({ id }) as never,
        ),
        closer_to_home: [],
      },
    });
    const refs = planPlaces(p, CATALOG).map((x) => x.ref);
    expect(refs).toEqual([
      "park:pine-nursery-park-bend",
      "park:farewell-bend-park-bend",
      "venue:venue-high-desert-museum",
      "venue:venue-central-library",
      "venue:venue-juniper-swim-fitness",
    ]);
  });

  it("never more than a handful", () => {
    const events = Array.from({ length: 20 }, (_, i) =>
      event({ slug: `e${i}`, park: `park-${i}`, venue: "x" }),
    );
    // Unknown slugs aren't parks we hold: they're skipped, not looked up.
    expect(planPlaces(plan({ events }), CATALOG)).toHaveLength(1);
    const many = CATALOG.venues.map((v) =>
      event({ slug: v.id, venue: v.name, town: v.town }),
    );
    const got = planPlaces(plan({ events: many }), CATALOG);
    // Only places that cost a request count toward the cap.
    // (lib/familiarity.test.ts tests the cap itself.)
    expect(
      got.filter((p) => p.placeId && !p.familiar).length,
    ).toBeLessThanOrEqual(PLAN_PLACES_MAX);
  });

  it("our own staple call for a civic venue rides along, at no cost", () => {
    const [lib] = planPlaces(
      plan({
        wheel_pick: null,
        events: [
          event({ venue: "Juniper Swim & Fitness Center", town: "Bend" }),
        ],
      }),
      CATALOG,
    );
    expect(lib.ref).toBe("venue:venue-juniper-swim-fitness");
    expect(lib.familiar).toBe("staple");
  });

  it("a venue's place id comes from the indoor places when the catalog has none", () => {
    const lib = planPlaces(
      plan({
        wheel_pick: null,
        events: [event({ venue: "Central Library", town: "Bend" })],
      }),
      CATALOG,
    )[0];
    expect(lib.ref).toBe("venue:venue-central-library");
    expect(lib.placeId).toMatch(/^ChIJ/);
    expect(lib.aliases).toContain("Central Library");
  });

  it("a park with no place id is listed with no id (unknown, no request)", () => {
    const [wp] = planPlaces(
      plan({
        wheel_pick: {
          ...plan().wheel_pick!,
          slug: "no-such-park",
          name: "No Such Park",
          url: "https://parkroulette.quest/parks/no-such-park",
        },
      }),
      CATALOG,
    );
    expect(wp.ref).toBe("park:no-such-park");
    expect(wp.placeId ?? null).toBeNull();
  });
});

describe("the plan carries tiers, and never stores them", () => {
  // That storePlan really drops it is proven against Postgres
  // (familiarity.db.test.ts): this one shows GET adds it live.
  it("GET adds familiarity live to the stored plan, which has none", async () => {
    stored.plan = plan();
    const got = await getPlan(DATE);
    expect(got.familiarity?.status).toBe("ok");
    expect(got.familiarity?.places).toEqual([
      {
        ref: "park:pine-nursery-park-bend",
        name: "Pine Nursery Park",
        town: "Bend",
        kind: "park",
        tier: "staple",
      },
    ]);
    expect(got.familiarity?.guidance.staple).toMatch(/no setup/);
    expect(stored.writes).toEqual([]);
    expect(stored.plan.familiarity).toBeUndefined();
  });

  it("a failed lookup is all unknown, and the plan still comes back", async () => {
    stored.plan = plan();
    const was = familiarity.impl;
    familiarity.impl = async () => {
      throw new Error("Places down");
    };
    try {
      const got = await getPlan(DATE);
      expect(got.wheel_pick?.slug).toBe("pine-nursery-park-bend");
      expect(got.familiarity?.status).toBe("api_error");
      expect(got.familiarity?.places.map((p) => p.tier)).toEqual([null]);
    } finally {
      familiarity.impl = was;
    }
  });

  it("storing a plan drops familiarity and lessons", () => {
    const live = {
      ...plan(),
      lessons: [],
      familiarity: {
        status: "ok" as const,
        places: [],
        guidance: { staple: "", known: "", discovery: "", unknown: "" },
      },
    };
    const kept = storablePlan(live);
    expect("familiarity" in kept).toBe(false);
    expect("lessons" in kept).toBe(false);
    expect(kept.wheel_pick?.slug).toBe("pine-nursery-park-bend");
    // The live plan itself is untouched.
    expect(live.familiarity).toBeDefined();
  });
});

describe("the places an issue names", () => {
  it("each outing's park or venue, under its own heading", () => {
    const issue = {
      wheel_pick: { park: "pine-nursery-park-bend" },
      plan_b: { kind: "venue", venue_id: "venue-sharc" },
      weekend: [
        { name: "Open swim", place: "Juniper Swim & Fitness Center" },
        { name: "Lights", place: "Downtown", event: "lights" },
        { name: "Picnic", place: "Somewhere", park: "farewell-bend-park-bend" },
      ],
    } as never;
    const { places, headings } = issuePlaces(issue, {
      catalog: CATALOG,
      parks: new Map(),
      eventData: new Map([
        [
          "lights",
          { data: { venue: { name: "High Desert Museum", town: "Bend" } } },
        ],
      ]),
    });
    expect(places.map((p) => p.ref)).toEqual([
      "park:pine-nursery-park-bend",
      "venue:venue-sharc",
      "venue:venue-juniper-swim-fitness",
      "venue:venue-high-desert-museum",
      "park:farewell-bend-park-bend",
    ]);
    expect(headings.get("plan_b")).toBe("venue:venue-sharc");
    expect(headings.get("weekend.1")).toBe("venue:venue-high-desert-museum");
  });
});
