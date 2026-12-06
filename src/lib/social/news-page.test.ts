import { describe, expect, it } from "vitest";
import { mainHash, mainPage, publishedDayOf } from "./news-page";

const PAGE = `<!doctype html><html><head>
<title>Ice season opens | BPRD</title>
<meta property="article:published_time" content="2026-12-05T21:52:14+00:00" />
<script type="application/ld+json">{"datePublished":"2026-01-01T00:00:00Z"}</script>
</head><body>
<header><nav class="navbar"><a>Closures</a> <a>The Pavilion is closed for the season</a></nav></header>
<main id="main">
  <div class="breadcrumbs">home news</div>
  <h1>Ice season opens at The Pavilion</h1>
  <p>The ice sheet is ready for the 2026-27 season at The Pavilion.</p>
  <div class="share social-links">Share this: Larkspur Community Center is closed</div>
  <aside><p>Juniper Swim &amp; Fitness Center is closed Dec. 25.</p></aside>
  <p>All public skate sessions are drop-in with rental skates available.</p>
</main>
<footer><p>Larkspur Community Center is closed for repairs until Dec. 20, 2026.</p></footer>
</body></html>`;

describe("a primary page's main content", () => {
  const p = mainPage(PAGE);
  it("keeps the article and drops menus, sidebars, share bars and footers", () => {
    expect(p.main).toContain("The ice sheet is ready for the 2026-27 season");
    expect(p.main).toContain("All public skate sessions are drop-in");
    expect(p.main).not.toMatch(/is closed/);
    expect(p.main).not.toContain("home news");
  });
  it("reads the headline and the page's own publish date", () => {
    expect(p.title).toBe("Ice season opens at The Pavilion");
    // article:published_time wins (it's the page's own), read in Bend.
    expect(p.publishedDay).toBe("2026-12-05");
  });
  it("falls back to this page's JSON-LD Article, then one Posted on line, then none", () => {
    const ld = (o: object) =>
      `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
    const url = "https://www.example.org/news/one/";
    expect(
      publishedDayOf(
        ld({ "@type": "NewsArticle", url, datePublished: "2026-12-06" }),
        "",
        url,
      ),
    ).toBe("2026-12-06");
    // Another page's, a bare datePublished, or no URL to match: no date.
    expect(
      publishedDayOf(
        ld({
          "@type": "NewsArticle",
          url: "https://www.example.org/news/two/",
          datePublished: "2026-12-06",
        }),
        "",
        url,
      ),
    ).toBeNull();
    expect(
      publishedDayOf(
        '<script>{"datePublished":"2026-12-06"}</script>',
        "",
        url,
      ),
    ).toBeNull();
    expect(
      publishedDayOf("<p>x</p>", "Posted on December 4, 2026 by staff"),
    ).toBe("2026-12-04");
    expect(publishedDayOf("<p>x</p>", "Date Posted: 11/20/2026 It was")).toBe(
      "2026-11-20",
    );
    // Several Posted on lines: a list of stories, not this one's date.
    expect(
      publishedDayOf(
        "<p>x</p>",
        "Posted on December 4, 2026 x Posted on October 15, 2024",
      ),
    ).toBeNull();
    // A date printed in the article isn't a publish date.
    expect(
      publishedDayOf("<p>x</p>", "November 24, 2026 Registration opens"),
    ).toBeNull();
  });
  it("uses the body when a page has no main or article", () => {
    const q = mainPage(
      "<body><nav>Menu</nav><div><p>Story time moves to the community room on Dec. 15, 2026.</p></div><footer>Hours</footer></body>",
    );
    expect(q.main).toBe(
      "Story time moves to the community room on Dec. 15, 2026.",
    );
  });
  it("fingerprints the main content, not its spacing", () => {
    expect(mainHash("a  b\nc")).toBe(mainHash("a b c"));
    expect(mainHash("a b c")).not.toBe(mainHash("a b d"));
  });
});

describe("the list of other stories", () => {
  it("ends the article at a Related News heading, even with no chrome class", () => {
    const p = mainPage(
      "<main><h1>Story time moves</h1><p>Story time moves to the community room on Dec. 15, 2026.</p><h2>Related News</h2><ul><li>Pool closed Posted on October 15, 2024</li></ul></main>",
    );
    expect(p.main).toBe(
      "Story time moves Story time moves to the community room on Dec. 15, 2026.",
    );
  });
});

describe("a project page's own updates", () => {
  it("never ends the article at its Latest updates, only at a list of other stories", () => {
    const p = mainPage(
      "<main><h1>Harmon Park boat</h1><p>A new boat is planned.</p><h2>Latest updates</h2><p>Designs go up for review on Dec. 15, 2026.</p><h2>Latest News</h2><p>Pool closed</p></main>",
    );
    expect(p.main).toContain("Designs go up for review on Dec. 15, 2026.");
    expect(p.main).not.toContain("Pool closed");
    expect(p.headAt).toEqual([0, p.main.indexOf("Latest updates")]);
  });
});

describe("broken HTML", () => {
  it("reads 1 MB of unclosed headings in well under a second, not minutes", () => {
    const adv = `<div class=main>${"<h2><span><b><i>".repeat(60000)}${"x".repeat(100)}</div>`;
    const t = performance.now();
    mainPage(adv, "https://x.org/");
    expect(performance.now() - t).toBeLessThan(2000);
    const adv2 = `<div>${"<a href='x'>".repeat(300000)}`;
    const t2 = performance.now();
    mainPage(adv2, "https://x.org/");
    expect(performance.now() - t2).toBeLessThan(2000);
  });
});

describe("a page of headings", () => {
  it("looks at 2000 heading tags at most", () => {
    const html = `<main>${Array.from({ length: 2100 }, (_, i) => `<h3>Day ${i}</h3><p>x</p>`).join("")}</main>`;
    expect(mainPage(html).headAt.length).toBe(2000);
  });
});
