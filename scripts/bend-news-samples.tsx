/**
 * Render a sample Bend family news carousel for design review, checked
 * the way a hand-in is: every item's primary page fetched live and every
 * quote found on it. Nothing is stored, uploaded or published.
 *
 *   pnpm exec tsx --conditions react-server scripts/bend-news-samples.tsx <out-dir> [draft.json]
 *
 * With no draft, it uses the built-in sample (real Bend Park & Recreation
 * District and Bend-La Pine Schools pages, December 2026, in our words).
 * Writes slide-N.png (feed), story/slide-N.png (the Story echo frames),
 * caption.txt and report.json.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CATALOG } from "../src/lib/news/catalog";
import { fetchPage } from "../src/lib/news/fetcher";
import {
  BendNewsDraft,
  hostOf,
  validateBendNews,
} from "../src/lib/social/bend-news";
import { slotFor } from "../src/lib/social/model";
import { slidePng } from "../src/lib/social/render";
import { venueHosts } from "../src/lib/social/validate";

const out = process.argv[2] ?? "/tmp/bend-news";
const file = process.argv[3];

const SAMPLE = {
  type: "bend_news",
  week_of: "2026-12-07",
  items: [
    {
      topic: "registration",
      town: "Bend",
      headline: "Winter and spring sign-ups open Tuesday",
      what: "Swim lessons, skating and no-school day camps for January to June. Sign-ups open at 6 am.",
      when: { kind: "on", from: "2026-12-08" },
      source: {
        url: "https://www.bendparksandrec.org/registration-opens-dec-8-for-winter-and-spring-recreation-programs/",
        quotes: [
          "Registration opens at 6 a.m. on Dec. 8, including the virtual waiting room",
          "This includes no-school day camps (including spring break), art, crafts, ice skating, technology, fitness, outdoors, cooking and more.",
          "All winter and spring programs open for registration including recreation, enrichment, sports, swim lessons and aquatics.",
        ],
      },
      published: {
        day: "2026-11-24",
        quote:
          "Registration opens Dec. 8 for winter and spring recreation programs November 24, 2026",
      },
    },
    {
      topic: "school_calendar",
      town: "Bend",
      headline: "Winter break runs Dec 21 to Jan 1",
      what: "Bend-La Pine Schools has no classes for two weeks. If you need camps or care, now is the time to look.",
      when: { kind: "range", from: "2026-12-21", to: "2027-01-01" },
      source: {
        url: "https://www.blschools.org/parent-resources/calendar",
        quotes: [
          "Monday, December 21 Winter Break - No School All Day",
          "Friday, January 1 Winter Break - No School All Day",
          "Bend-La Pine Schools Education Center 520 NW Wall Street Bend OR 97703",
        ],
      },
    },
    {
      topic: "park_project",
      town: "Bend",
      headline: "Harmon Park is getting a new boat",
      what: "Designs for a new boat play structure go up for families to rank by year's end. Building is planned for summer 2027.",
      when: { kind: "as_of" },
      source: {
        url: "https://www.bendparksandrec.org/work-begins-to-replace-boat-at-harmon-park/",
        quotes: [
          "Bend Park and Recreation District is taking steps to add a new boat-themed piece of playground equipment at Harmon Park.",
          "Design concepts are expected to be available for community review and feedback by the end of 2026, with installation tentatively planned for summer 2027.",
        ],
      },
    },
    {
      topic: "closure",
      town: "Bend",
      headline: "Sawyer Park's parking lot is closed",
      what: "Walk or bike in on the Deschutes River Trail. The lot stays closed for construction until next summer.",
      when: { kind: "as_of" },
      source: {
        url: "https://www.bendparksandrec.org/sawyer-park-project-begins-parking-lot-closes-oct-26/",
        quotes: [
          "The park remains open to pedestrian and bike users along the Deschutes River Trail; however, beginning Monday, Oct. 26, the parking lot, accessed from O.B. Riley Road, will be closed for construction activity.",
          "is expected to be completed next summer",
        ],
      },
    },
    {
      topic: "opening",
      town: "Bend",
      headline: "Drop-in skating is on at The Pavilion",
      what: "Public skate sessions need no reservation, and rental skates are there. Youth pay $8, and kids under 3 are free.",
      when: { kind: "as_of" },
      source: {
        url: "https://www.bendparksandrec.org/ice-season-opens-at-the-pavilion/",
        quotes: [
          "All public skate sessions are drop-in with rental skates available and no reservation needed.",
          "Youth (3-18) and Honored Citizen (80+) fee is $8.00. Children under 3 are free with paying adult.",
          "The ice sheet is ready for the 2026-27 season at The Pavilion",
        ],
      },
    },
  ],
};

async function main() {
  const draft = BendNewsDraft.parse(
    file ? JSON.parse(await readFile(file, "utf8")) : SAMPLE,
  );
  const { date: slotDate, publishAt } = slotFor("bend_news", draft.week_of);
  const r = await validateBendNews(
    draft,
    { slotDate, publishAt, checkDay: "2026-12-06" },
    {
      fetch: async (url) => {
        const p = await fetchPage(url, [hostOf(url)]);
        return {
          status: p.status,
          text: p.text,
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
  await mkdir(join(out, "story"), { recursive: true });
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
  await writeFile(join(out, "caption.txt"), r.spec.caption ?? "");
  for (let i = 0; i < r.spec.slides.length; i++) {
    await writeFile(
      join(out, `slide-${i + 1}.png`),
      await slidePng(r.spec.slides, i, null),
    );
    await writeFile(
      join(out, "story", `slide-${i + 1}.png`),
      await slidePng(r.spec.slides, i, null, "story"),
    );
  }
  console.log(`${r.spec.slides.length} slides in ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
