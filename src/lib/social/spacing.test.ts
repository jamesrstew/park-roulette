import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  coverTopHeight,
  headlineBand,
  headlineFit,
  headlineLines,
  CONTENT,
  HEADLINE,
  parkPickFit,
  STORY_SAFE,
  textWidth,
  storyPickFit,
} from "@/components/social/fit";
import type { SlideSpec } from "./model";

/** The longest park names we have (Nov 2026), and a short one. */
const LONG_PARKS = [
  "Big Sky Park & Luke Damon Sports Complex",
  "Coffield Community Center Playground",
  "Finley Butte Sports Complex & Park",
];

/** A wordy weekend: two-line conditions and a chance of rain both days. */
const wordy = [
  {
    label: "Saturday",
    condition: "Chance rain and snow showers then mostly cloudy",
    icon: "rain",
    high: 41,
    low: 28,
    precip: 70,
  },
  {
    label: "Sunday",
    condition: "Slight chance snow showers then partly sunny",
    icon: "snow",
    high: 39,
    low: 22,
    precip: 40,
  },
];

describe("Friday's Weekend Pick Story keeps clear of Instagram's bars", () => {
  it("fits every park we have with a wordy forecast, a picture about 2:1 and all", async () => {
    const { default: all } = await import("../../../data/parks.json");
    const names = [
      ...LONG_PARKS,
      ...(all as { name: string }[]).map((p) => p.name),
    ];
    for (const park of names)
      for (const days of [wordy, wordy.slice(0, 1), []]) {
        const f = storyPickFit({ park, days });
        expect(f.fits, `${park}, ${days.length} days`).toBe(true);
        expect(f.nameLines).toBeLessThanOrEqual(2);
        expect(f.picture).toBeGreaterThanOrEqual(440);
      }
    // The wordy weekend's box stays compact.
    expect(
      storyPickFit({ park: "Ponderosa Park", days: wordy }).forecast,
    ).toBeLessThanOrEqual(300);
  });

  it("draws nothing over the top bar or the reply bar, even for the longest name", async () => {
    const { slidePng } = await import("./render");
    const slide: SlideSpec = {
      t: "story",
      park: LONG_PARKS[0],
      town: "Bend",
      days: wordy,
      photo: null,
      cta: "Reply PICK",
    };
    const png = await slidePng([slide], 0, null);
    for (const [top, height] of [
      [0, STORY_SAFE.top - 4],
      [STORY_SAFE.bottom + 4, 1920 - STORY_SAFE.bottom - 4],
    ]) {
      const band = await sharp(png)
        .extract({ left: 0, top, width: 1080, height })
        .png()
        .toBuffer();
      const stats = await sharp(band).stats();
      for (const c of stats.channels.slice(0, 3))
        expect(c.max - c.min, `rows ${top}+`).toBeLessThanOrEqual(2);
    }
  }, 30_000);
});

describe("the cover's headline fills its band", () => {
  const covers = [
    "Thanksgiving weekend: 4 ideas at home",
    "Helicopter Santa, glowing parades and stars",
    "Snow day? 4 cozy ideas for a slow morning at home",
    "Family events this week in Central Oregon",
    "Snow day!",
  ];
  it("as big as fits, in four lines at most, never one word alone at the end", () => {
    for (const story of [false, true])
      for (const words of covers) {
        const band = headlineBand(
          story,
          1,
          coverTopHeight("At home this weekend", undefined, false),
        );
        const size = headlineFit(words, band);
        const l = headlineLines(words, size, CONTENT.width);
        expect(l.length, words).toBeLessThanOrEqual(HEADLINE.maxLines);
        expect(
          l.length * size * HEADLINE.lineHeight,
          words,
        ).toBeLessThanOrEqual(band);
        if (l.length > 1) expect(l[l.length - 1], words).toBeGreaterThan(1);
      }
    // Short headlines set bigger than long ones.
    const band = headlineBand(false, 0, 170);
    expect(headlineFit("Snow day!", band)).toBeGreaterThan(
      headlineFit(covers[2], band),
    );
  });
});

describe("the cover's headline never runs off the card", () => {
  it("steps down until its longest word fits the width", () => {
    for (const words of [
      "Extraordinary playgrounds near Bend",
      "Snowshoeing trails for little legs",
      "Happy Thanksgiving, crafty families!",
    ])
      for (const story of [false, true]) {
        const size = headlineFit(
          words,
          headlineBand(
            story,
            1,
            coverTopHeight("At home this weekend", undefined, false),
          ),
        );
        for (const w of words.split(" "))
          expect(textWidth(w, size), `${words}: ${w}`).toBeLessThanOrEqual(
            CONTENT.width - 24,
          );
      }
  });

  it("draws a long-word cover with nothing past the card's right edge", async () => {
    const { slidePng } = await import("./render");
    const cover: SlideSpec = {
      t: "headline",
      words: "Extraordinary playgrounds near Bend",
      highlight: "playgrounds",
      kicker: "At home this weekend",
      swipe: true,
      sub: ["Central Oregon"],
    };
    for (const frame of ["feed", "story"] as const) {
      const png = await slidePng([cover, cover], 0, null, frame);
      // Between the content's right edge (980) and the card's border (1025).
      const strip = await sharp(png)
        .extract({ left: 992, top: 300, width: 26, height: 800 })
        .png()
        .toBuffer();
      const stats = await sharp(strip).stats();
      for (const c of stats.channels.slice(0, 3))
        expect(c.max - c.min, frame).toBeLessThanOrEqual(2);
    }
  }, 30_000);
});

describe("the teaser's park slide never overprints", () => {
  it("fits the longest park names with the longest why, feed and Story", () => {
    const why =
      "It opened in fall 2025 on the old Sisters Elementary site, so plenty of families haven't been yet. Saturday's forecast in Sisters is a high of 47 with only a slight chance of rain or snow. Aim for 11 am to 2 pm, then cocoa downtown after.".padEnd(
        300,
        " ok",
      );
    for (const park of [
      "Big Sky Park & Luke Damon Sports Complex",
      "Pilot Butte Neighborhood Park",
      "American Legion Community Park",
      "Coffield Community Center Playground",
    ])
      for (const story of [false, true])
        for (const credit of [false, true]) {
          const f = parkPickFit(
            { park, town: "Redmond", why: why.slice(0, 300) },
            { story, credit },
          );
          expect(f.fits, `${park} ${story} ${credit}`).toBe(true);
        }
  });
});
