/**
 * Bend family news stories for the layout tests: realistic, in-schema
 * copy (sample facts, never posted) for every way the detail slides
 * split: 3+3, 3+1, 2+2, one point, with and without a date, the
 * five-point story that splits at its second heading, a long one and one
 * at the copy limits. "p22" is the Harmon Park post (Dec 14, 2026).
 */
import type { NewsItem } from "@/lib/social/bend-news-types";

const base = {
  topic: "registration",
  town: "Bend",
  what: "x",
  source: {
    name: "Bend Park & Recreation District",
    url: "https://www.bendparksandrec.org/x/",
    quotes: [],
  },
  isNew: false,
};
const dated = {
  when: { kind: "on", from: "2026-12-16", time: "6 am" },
  whenLabel: "Wed, Dec 16 · 6 am",
} as const;
const asOf = { when: { kind: "as_of" }, whenLabel: "" } as const;

export const CASES: Record<string, NewsItem> = {
  p22: {
    ...base,
    ...asOf,
    topic: "park_project",
    headline: "Harmon Park is getting a new play boat",
    details: [
      {
        title: "What's happening",
        points: [
          "A new boat-themed play piece is planned for the park",
          "Concepts should go up on the project page by the end of 2026",
          "The build is tentatively set for summer 2027",
        ],
      },
      {
        title: "How to weigh in",
        points: [
          "Sign up for project emails on the BPRD project page",
          "Rank your favorite in a survey once the concepts are up",
        ],
      },
    ],
  },
  five: {
    ...base,
    isNew: true,
    headline: "BPRD winter sign-ups open",
    details: [
      {
        title: "What opens",
        points: [
          "No-school day camps, spring break included",
          "Skating, art, crafts, cooking and more",
          "Classes and leagues from January to early June",
        ],
      },
      {
        title: "How to get a spot",
        points: [
          "Sign-ups open at 6 am on Tuesday, Dec 8",
          "Log in before 6 am to join the online waiting room",
        ],
      },
    ],
    when: { kind: "on", from: "2026-12-08", time: "6 am" },
    whenLabel: "Tue, Dec 8 · 6 am",
  },
  s33_date: {
    ...base,
    ...dated,
    headline: "Winter swim lessons open for sign-ups",
    details: [
      {
        title: "Who it's for",
        points: [
          "Kids 6 months to 12 years, in parent and child or on their own",
          "Every level, from first splashes to swim team prep",
          "Classes at Juniper Swim & Fitness Center in Bend",
        ],
      },
      {
        title: "How to sign up",
        points: [
          "Sign-ups open at 6 am on Wednesday, Dec 16",
          "Create your family account before then to save time",
          "Popular times fill in the first hour, so have a backup",
        ],
      },
    ],
  },
  s33_nodate: {
    ...base,
    ...asOf,
    topic: "park_project",
    headline: "Pine Nursery Park adds a new nature play area",
    details: [
      {
        title: "What's new",
        points: [
          "Log steppers, a sand dig and a small climbing boulder",
          "A shade sail and two new benches for grown-ups",
          "It sits next to the existing big playground",
        ],
      },
      {
        title: "Good to know",
        points: [
          "The main parking lot is open as usual",
          "Restrooms are open year-round at the north lot",
          "Leashed dogs are welcome on the paths",
        ],
      },
    ],
  },
  s31_date: {
    ...base,
    ...dated,
    topic: "closure",
    headline: "Juniper pool closes for a week of repairs",
    details: [
      {
        title: "What's closed",
        points: [
          "The leisure pool and the lap pool, all week",
          "Swim lessons that week move to the next session",
          "The gym and fitness classes stay open",
        ],
      },
      {
        title: "What to do",
        points: ["Try Cascade Swim Center in Redmond while it's closed"],
      },
    ],
  },
  s31_nodate: {
    ...base,
    ...asOf,
    topic: "park_project",
    headline: "Larkspur Park's playground is being replaced",
    details: [
      {
        title: "What's changing",
        points: [
          "The old wood play structure comes out this winter",
          "A new accessible playground goes in by summer",
          "The trail and the community center stay open",
        ],
      },
      {
        title: "Meanwhile",
        points: ["Ponderosa Park's playground is a short drive away"],
      },
    ],
  },
  s22_date: {
    ...base,
    ...dated,
    topic: "library",
    headline: "Free winter reading kits at the library",
    details: [
      {
        title: "What's in it",
        points: [
          "A book, a reading log and a small prize for finishing",
          "Kits for babies, preschoolers and kids up to 12",
        ],
      },
      {
        title: "How to get one",
        points: [
          "Pick one up at any Deschutes library branch",
          "No sign-up needed, just a library card",
        ],
      },
    ],
  },
  s22_nodate: {
    ...base,
    ...asOf,
    topic: "park_project",
    headline: "Riverbend Park's splash pad gets new jets",
    details: [
      {
        title: "What's new",
        points: [
          "Six new ground jets and a tipping bucket",
          "A softer surface around the edge for little ones",
        ],
      },
      {
        title: "When",
        points: [
          "Work wraps up in the spring",
          "It opens with the other splash pads in June",
        ],
      },
    ],
  },
  one_date: {
    ...base,
    ...dated,
    topic: "closure",
    headline: "Juniper pool closes for repairs",
    details: [
      {
        title: "What to know",
        points: ["Both pools are closed all week while the work is done"],
      },
    ],
  },
  one_nodate: {
    ...base,
    ...asOf,
    topic: "park_project",
    headline: "Harmon Park is getting a new play boat",
    details: [
      {
        title: "What's next",
        points: ["Families get to rank the designs by the end of 2026"],
      },
    ],
  },
  one_short: {
    ...base,
    ...dated,
    topic: "closure",
    headline: "Pool closes",
    details: [{ title: "What to know", points: ["Closed all week"] }],
  },
  long3_short2: {
    ...base,
    ...dated,
    topic: "registration",
    headline: "Spring youth soccer sign-ups open",
    details: [
      {
        title: "Who can play",
        points: [
          "Kids in kindergarten through 8th grade, teamed by grade",
          "Practices start in April on weeknights at Big Sky Park",
          "Games are Saturday mornings from mid-April to early June",
        ],
      },
      {
        title: "How to sign up",
        points: ["Sign up online", "Call 541-389-7275"],
      },
    ],
  },
  two_points: {
    ...base,
    ...asOf,
    topic: "closure",
    headline: "Sawyer Park's parking lot is closed",
    details: [
      {
        title: "Getting there",
        points: [
          "Walk or bike in on the Deschutes River Trail",
          "The lot stays closed until the work ends next summer",
        ],
      },
    ],
  },
  long: {
    ...base,
    topic: "school_calendar",
    headline: "Bend-La Pine winter break runs two full weeks",
    details: [
      {
        title: "What families should know first",
        points: [
          "There is no school from Monday, Dec 21 through Friday, Jan 1",
          "Classes start again on Monday, Jan 4 at the usual times",
          "BPRD no-school day camps fill fast, so sign up early this week",
        ],
      },
    ],
    when: { kind: "range", from: "2026-12-21", to: "2027-01-01" },
    whenLabel: "Dec 21 to Jan 1",
  },
  max: {
    ...base,
    ...dated,
    town: "Deschutes County",
    headline: "Swim lessons and camps open for winter",
    source: {
      name: "Redmond Area Park and Recreation District",
      url: "https://www.raprd.org/x",
      quotes: [],
    },
    details: [
      {
        title: "What families need to know this week",
        points: [
          "Swim lessons, skating and no-school day camps for kids who are ages 3 to 12, too",
          "Swim lessons, skating and no-school day camps for kids who are ages 3 to 12, too",
          "Bring a helmet along",
        ],
      },
    ],
  },
};

/** Realistic teaser headlines (8 words, 48 characters at most), short to long. */
export const HEADLINES = [
  "Big Sky Park gets new swings",
  "Library story time returns",
  "Juniper Swim reopens Monday",
  "Pool closes",
  "Free skate at The Pavilion",
  "BPRD winter sign-ups open",
  "Harmon Park is getting a new play boat",
  "Sawyer Park's parking lot is closed",
  "Pine Nursery Park adds a nature play area",
  "Bend-La Pine winter break runs two full weeks",
  "Riverbend splash pad gets new jets",
  "Ice skating lessons open for kids ages 4 to 12",
  "Farmers market moves indoors for winter",
  "New all-abilities playground opens at Alpenglow",
];
