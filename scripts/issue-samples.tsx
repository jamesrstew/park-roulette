/**
 * Sample Bend Playground Passport issues in the friend voice
 * (docs/voice.md, "The Thursday email tells the weekend as one plan"),
 * rendered as the email's HTML and text, for review before a voice change
 * ships. Illustrative copy, never sent.
 *
 *   pnpm tsx scripts/issue-samples.tsx <out-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG } from "@/lib/news/catalog";
import type { Issue } from "@/lib/news/issue";
import { renderHtml, renderText } from "@/lib/news/template";

const out = process.argv[2] ?? "issue-samples";
mkdirSync(out, { recursive: true });

const day = (
  date: string,
  label: string,
  condition: string,
  icon: "rain" | "partly-cloudy" | "sunny" | "cloudy",
  high: number,
  low: number,
  precip: number | null,
) => ({ date, label, condition, icon, high, low, precip });

const SAMPLES: Record<string, Issue> = {
  // The November 26, 2026 issue, rewritten with the same facts.
  thanksgiving: {
    issue_date: "2026-11-26",
    subject: "Pool Friday, Sisters Saturday",
    preview: "Plus a Nutcracker matinee and a museum where kids get in free.",
    hello: {
      text: "Happy Thanksgiving! I hope today is slow, full and warm. The forecast has one dry day, Saturday, partly sunny and 49, with rain on both sides, so here's how I'd play it.",
    },
    weekend_ahead: {
      days: [
        day("2026-11-27", "Friday", "Rain", "rain", 53, 35, 88),
        day(
          "2026-11-28",
          "Saturday",
          "Partly sunny",
          "partly-cloudy",
          49,
          37,
          null,
        ),
        day("2026-11-29", "Sunday", "Rain", "rain", 50, 39, 84),
      ],
      note: "Best park window: Saturday, 11 am to 2 pm",
    },
    bullets: [
      "Friday: rec swim at Juniper, out of the rain",
      "Saturday: Sisters by 10:30, lunch there, then The Nutcracker",
      "Staying close Saturday? A history museum where kids get in free",
    ],
    wheel_pick: {
      park: "sisters-community-park-sisters",
      why_now:
        "It opened in fall 2025 on the old Sisters Elementary site, so plenty of families haven't been yet, and there's open grass to run.",
      who_for:
        "Kids who need room to run after a long holiday week, and older kids who want a ball game.",
      bring:
        "A ball for the courts, a warm drink for the picnic tables and a small towel for damp seats.",
    },
    plan_b: {
      kind: "venue",
      venue_id: "venue-juniper-swim-fitness",
      for_day: "2026-11-27",
      why_kids:
        "Kids jump off the low diving boards, swing on the rope, ride the slides and play water basketball. The littlest swimmers get their own small pool.",
      // A real issue prints Friday's rec swim sessions, quoted from the
      // venue's page; this sample doesn't invent them.
      hours: "[Friday's rec swim session times, from the venue's page]",
      cost: "$8 for ages 3 to 18, $10 for adults, free for ages 2 and under",
      tip: "School's out Friday, so it'll be busy. Kids under 10 need a swimmer 16 or older with them, so bring a grown-up who'll get wet.",
      evidence: [],
    },
    weekend: [
      {
        name: "Deschutes Historical Museum",
        day: "2026-11-28",
        time: "10 am to 4:30 pm",
        cost: "Free for ages 17 and under, $10 adults",
        place: "129 NW Idaho Ave",
        town: "Bend",
        what: "If Sisters is too far this weekend: local history a few blocks from downtown, and kids get in free. Plan about an hour (it's closed Sunday).",
        url: "https://www.deschuteshistory.org/",
        evidence: [],
      },
      {
        name: "The Nutcracker: A Child's Tale",
        day: "2026-11-28",
        time: "1:30 pm",
        cost: "$24.15 ages 3 to 11, plus $8 fee",
        place: "Tower Theatre",
        town: "Bend",
        what: "The holiday ballet, danced by a local ballet school. Eat lunch in Sisters and leave by 12:30 for the 1:30 matinee. Kids 3 and under on a lap are free.",
        url: "https://www.towertheatre.org/",
        evidence: [],
      },
    ],
    passport: {
      challenge_id: "challenge-new-to-you",
      text: "Sisters counts: if your family has never stamped it, Saturday is the day. Then rate it for the next family.",
    },
    signoff: {
      text: "Spotted a closure or an icy slide? Hit reply and tell me. Enjoy the long weekend.",
    },
  } as unknown as Issue,
  // An ordinary December week (illustrative forecast). It shows the
  // opener and the plan's shape only: a real week adds two or three
  // verified outings under This weekend.
  december: {
    issue_date: "2026-12-03",
    subject: "A Redmond park for climbers",
    preview:
      "Sunday afternoon is the warmest stretch, and there's a trail lap too.",
    hello: {
      text: "Happy December! Both weekend days look dry in the forecast, in the low 40s, with Sunday afternoon the warmest. Save that for the drive north.",
    },
    weekend_ahead: {
      days: [
        day("2026-12-04", "Friday", "Cloudy", "cloudy", 38, 24, 20),
        day(
          "2026-12-05",
          "Saturday",
          "Partly sunny",
          "partly-cloudy",
          41,
          22,
          null,
        ),
        day("2026-12-06", "Sunday", "Sunny", "sunny", 43, 23, null),
      ],
      note: "Best park window: Sunday, noon to 3 pm",
    },
    bullets: [
      "Saturday: [a verified event from the week's list goes here]",
      "Sunday, noon to 3: climbing and a trail lap in Redmond",
    ],
    wheel_pick: {
      park: "american-legion-community-park-redmond",
      why_now:
        "Climbers get a real workout here, and a trail starts right at the park for a lap once hands get cold.",
      who_for:
        "Big kids who climb everything, and little ones happy on a walk.",
      bring: "Gloves for cold rails and a thermos for you.",
    },
    passport: {
      challenge_id: "challenge-three-towns",
      text: "Three towns this winter: Sunday's park adds Redmond. Where's your next one?",
    },
    signoff: {
      text: "Seen a playground with its slide closed? Hit reply and I'll get it on the map.",
    },
  } as unknown as Issue,
};

const park = (slug: string) =>
  slug.startsWith("sisters")
    ? { name: "Sisters Community Park", city: "Sisters" }
    : { name: "American Legion Community Park", city: "Redmond" };

for (const [name, issue] of Object.entries(SAMPLES)) {
  const o = {
    catalog: CATALOG,
    site: "https://parkroulette.quest",
    number: 2,
    park,
    links: "direct" as const,
    // The weather card is drawn from the live site; only a sent issue's
    // date has one there.
    weatherImage: issue.issue_date === "2026-11-26",
    unsubscribeUrl: "https://parkroulette.quest/news/unsubscribe",
    postalAddress:
      "True Craft Ventures LLC, 3400 NE John Olsen Avenue, Suite 200, Hillsboro, OR 97124",
  };
  writeFileSync(join(out, `${name}.html`), renderHtml(issue, o));
  writeFileSync(join(out, `${name}.txt`), renderText(issue, o));
  console.log(join(out, `${name}.html`));
}
