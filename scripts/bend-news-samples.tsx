/**
 * Render a sample Bend family news post for design review, checked the
 * way a hand-in is: the story's (and backups') primary page fetched live,
 * read in its main content, every quote found there. Nothing is stored,
 * uploaded or published.
 *
 *   pnpm exec tsx --conditions react-server scripts/bend-news-samples.tsx <out-dir> [draft.json]
 *   pnpm exec tsx --conditions react-server scripts/bend-news-samples.tsx <out-dir> --layout
 *
 * With no draft, it uses the built-in sample: Bend Park & Recreation
 * District's winter and spring registration (December 2026), in our
 * words, with two real BPRD backups. --layout draws a SYNTHETIC layout
 * check instead (made-up facts, never posted): a "Bend and nearby" story
 * with the "Just in" stamp, into <out-dir>/layout-check.
 *
 * Writes slide-N.png (feed), story/slide-N.png (the Story echo frame),
 * caption.txt and report.json.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CATALOG } from "../src/lib/news/catalog";
import { fetchPageHtml } from "../src/lib/news/fetcher";
import {
  BendNewsDraft,
  composeBendNews,
  echoSlides,
  hostOf,
  validateBendNews,
} from "../src/lib/social/bend-news";
import type { NewsItem } from "../src/lib/social/bend-news-types";
import { type PostSpec, slotFor } from "../src/lib/social/model";
import { mainPage } from "../src/lib/social/news-page";
import { slidePng } from "../src/lib/social/render";
import { venueHosts } from "../src/lib/social/validate";

const out = process.argv[2] ?? "/tmp/bend-news";
const arg = process.argv[3];

const BPRD = "https://www.bendparksandrec.org";

const SAMPLE = {
  type: "bend_news",
  week_of: "2026-12-07",
  story: {
    topic: "registration",
    town: "Bend",
    headline: "BPRD winter sign-ups open Tuesday at 6 am",
    what: "No-school day camps, skating, art and more, for January to early June.",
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
    source: {
      url: `${BPRD}/registration-opens-dec-8-for-winter-and-spring-recreation-programs/`,
      quotes: [
        "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room that will create a randomly selected queue for patrons logged on before 6 a.m.",
        "This includes no-school day camps (including spring break), art, crafts, ice skating, technology, fitness, outdoors, cooking and more.",
        "Available activities include programs held in January through early June and sports leagues with registration deadlines during this time.",
      ],
    },
  },
  backups: [
    {
      topic: "park_project",
      town: "Bend",
      headline: "Harmon Park is getting a new boat",
      what: "Designs for a new boat play structure go up for families to rank by year's end.",
      details: [
        {
          title: "What's next",
          points: [
            "Design ideas go up for families to rank by the end of 2026",
            "Building is planned for summer 2027",
          ],
        },
      ],
      when: { kind: "as_of" },
      source: {
        url: `${BPRD}/work-begins-to-replace-boat-at-harmon-park/`,
        quotes: [
          "Bend Park and Recreation District is taking steps to add a new boat-themed piece of playground equipment at Harmon Park.",
          "Design concepts are expected to be available for community review and feedback by the end of 2026, with installation tentatively planned for summer 2027.",
          "complete a survey by ranking their preferences and provide feedback",
        ],
      },
    },
    {
      topic: "closure",
      town: "Bend",
      headline: "Sawyer Park's parking lot is closed",
      what: "Walk or bike in on the Deschutes River Trail while the lot is closed.",
      details: [
        {
          title: "Getting there",
          points: [
            "Walk or bike in on the Deschutes River Trail",
            "The lot stays closed until the work ends next summer",
          ],
        },
      ],
      when: { kind: "as_of" },
      source: {
        url: `${BPRD}/sawyer-park-project-begins-parking-lot-closes-oct-26/`,
        quotes: [
          "The park remains open to pedestrian and bike users along the Deschutes River Trail; however, beginning Monday, Oct. 26, the parking lot, accessed from O.B. Riley Road, will be closed for construction activity.",
          "is expected to be completed next summer",
        ],
      },
    },
  ],
};

/** A SYNTHETIC story for a layout check only (made-up facts, never posted). */
const LAYOUT: NewsItem = {
  topic: "closure",
  town: "Redmond",
  headline: "The Hub pool closes for repairs next week",
  what: "Lap and family swim are off for the week. The gym stays open.",
  details: [
    {
      title: "What to know",
      points: [
        "Lap and family swim are off Dec 14 to 18",
        "The gym and the climbing wall stay open",
      ],
    },
  ],
  when: { kind: "range", from: "2026-12-14", to: "2026-12-18" },
  whenLabel: "Closed Dec 14 to 18",
  source: {
    name: "Redmond Area Park and Recreation District",
    url: "https://www.raprd.org/the-hub",
    quotes: [],
  },
  isNew: true,
};

async function draw(spec: PostSpec, dir: string, prefix: string) {
  await mkdir(join(dir, "story"), { recursive: true });
  await writeFile(join(dir, `${prefix}caption.txt`), spec.caption ?? "");
  for (let i = 0; i < spec.slides.length; i++)
    await writeFile(
      join(dir, `${prefix}slide-${i + 1}.png`),
      await slidePng(spec.slides, i, null),
    );
  for (let i = 0; i < echoSlides("bend_news", spec.slides.length); i++)
    await writeFile(
      join(dir, "story", `${prefix}slide-${i + 1}.png`),
      await slidePng(spec.slides, i, null, "story"),
    );
}

async function main() {
  if (arg === "--layout") {
    const spec = composeBendNews(LAYOUT, { slotDate: "2026-12-07" });
    await draw(spec, join(out, "layout-check"), "SYNTHETIC-");
    console.log(spec.caption);
    return;
  }
  const draft = BendNewsDraft.parse(
    arg ? JSON.parse(await readFile(arg, "utf8")) : SAMPLE,
  );
  const { date: slotDate, publishAt } = slotFor("bend_news", draft.week_of);
  const r = await validateBendNews(
    draft,
    { slotDate, publishAt, checkDay: "2026-12-06" },
    {
      fetch: async (url) => {
        const p = await fetchPageHtml(url, [hostOf(url)]);
        const read = p.html ? mainPage(p.html, p.finalUrl || url) : null;
        return {
          status: p.status,
          finalUrl: p.finalUrl,
          main: read?.main ?? "",
          title: read?.title ?? "",
          heads: read?.heads ?? [],
          contentType: p.contentType,
          publishedDay: read?.publishedDay ?? null,
          blocked: p.blocked,
          unreachable: p.unreachable,
        };
      },
      venues: CATALOG.venues.map((v) => ({
        hosts: venueHosts(v),
        name: v.name,
        town: v.town,
      })),
      recent: [],
      tips: [],
      issueUrls: new Set(),
      eventUrls: new Set(),
    },
  );
  await mkdir(out, { recursive: true });
  await writeFile(
    join(out, "report.json"),
    JSON.stringify({ ...r, spec: undefined }, null, 2),
  );
  console.log(
    JSON.stringify(
      { ok: r.ok, errors: r.errors, warnings: r.warnings, cut: r.cut },
      null,
      2,
    ),
  );
  if (!r.spec) return;
  await draw(r.spec, out, "");
  console.log(`${r.spec.slides.length} slides in ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
