import { createHash } from "node:crypto";
import { pacific } from "@/lib/news/time";
import { normalizeText, pageText } from "@/lib/news/validate";

/**
 * A primary source's page as Bend family news reads it: only its main
 * content (never the menus, header, footer, sidebars or "Related news"
 * lists, where a site names every facility and older stories), its
 * headlines (og:title, <title>, h1), and when the page itself says it was
 * published. Quotes must be found in the main content, so nobody can
 * "prove" a closure from a footer's facility list. Pure.
 */

export type MainPage = {
  /** The main content as plain text (lib/news/validate.ts pageText). */
  main: string;
  /** The page's h1, else its og:title, else its <title>. */
  title: string;
  /** Every headline the page gives: og:title, <title>, h1 (deduped). */
  heads: string[];
  /**
   * The Pacific day the page says it was published: article:published_time,
   * or JSON-LD datePublished on an Article, NewsArticle or WebPage that is
   * this page, or one "Posted on" / "Date Posted" line in the main content
   * (never when it has several: that's a list of stories). Null otherwise.
   */
  publishedDay: string | null;
  /** Where each heading (h1 to h6) starts in `main`. */
  headAt: number[];
};

const TAG = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g;
/** Elements that never hold an article's words. */
const CHROME_TAGS = new Set(["nav", "header", "footer", "aside", "form"]);
const CHROME_ROLES =
  /\brole\s*=\s*["']?(navigation|banner|contentinfo|complementary|search|menu|menubar)\b/i;
/** Class or id words that mark site chrome (whole tokens). */
const CHROME_TOKEN =
  /^(nav|navbar|navigation|subnav|menu|menus|mega-?menu|site-header|header|masthead|breadcrumbs?|share|sharing|social|cookies?|cookie-banner|skip-link|skip|widget|widgets|pagination|post-navigation|toolbar|search|alert-bar|tags?)$|^(menu|nav|social|cookie|skip|widget)[-_]/i;
/** Class or id pieces that mark chrome anywhere in the token. */
const CHROME_PART =
  /footer|related[-_]?|sidebar|views-row|news-list|more-news|other-news|recent-posts/i;
/**
 * A heading that starts the list of other stories: the article ends there.
 * Only a list of sibling stories ("Related News", "More Stories"), never a
 * project page's own "Latest updates".
 */
/** Heading tags looked at, at most, nested or not (a page has dozens). */
const MAX_HEADINGS = 2000;
const MORE_NEWS =
  /<h[1-6]\b[^>]*>\s*(?:<[^>]+>\s*){0,6}(?:related|other|more|recent|latest)\s+(?:news|stories|posts|articles)\s*(?:<[^>]+>\s*){0,6}<\/h[1-6]>/i;

function attr(attrs: string, name: string): string {
  const m = new RegExp(
    `\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(attrs);
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : "";
}

function isChrome(tag: string, attrs: string): boolean {
  if (CHROME_TAGS.has(tag)) return true;
  if (CHROME_ROLES.test(attrs)) return true;
  const tokens = `${attr(attrs, "class")} ${attr(attrs, "id")}`
    .split(/\s+/)
    .filter(Boolean);
  return tokens.some((t) => CHROME_TOKEN.test(t) || CHROME_PART.test(t));
}

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** [start, end) of the element whose opening tag starts at `at`. */
function elementEnd(html: string, at: number, tag: string): number {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, "gi");
  re.lastIndex = at;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1]) depth--;
    else if (!m[2]) depth++;
    if (depth === 0) return m.index + m[0].length;
  }
  return html.length;
}

/** The html with every element `drop` picks (and all inside it) removed. */
export function withoutElements(
  html: string,
  drop: (tag: string, attrs: string) => boolean,
): string {
  let out = "";
  let from = 0;
  TAG.lastIndex = 0;
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    const tag = m[2].toLowerCase();
    if (m[1] || VOID.has(tag) || /\/\s*$/.test(m[3])) continue;
    if (!drop(tag, m[3])) continue;
    const end = elementEnd(html, m.index, tag);
    out += html.slice(from, m.index) + " ";
    from = end;
    TAG.lastIndex = end;
  }
  return out + html.slice(from);
}

/** The inner html of the first element `pick` matches, or null. */
function innerOf(
  html: string,
  pick: (tag: string, attrs: string) => boolean,
): string | null {
  TAG.lastIndex = 0;
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    const tag = m[2].toLowerCase();
    if (m[1] || VOID.has(tag) || !pick(tag, m[3])) continue;
    const end = elementEnd(html, m.index, tag);
    return html.slice(m.index + m[0].length, end);
  }
  return null;
}

/** "2026-10-21T21:52:14+00:00" as its Pacific day, or null. */
function isoDay(s: string): string | null {
  const v = s.trim();
  // A bare date is that day, not UTC midnight's Pacific day before.
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = Date.parse(v);
  if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T/.test(v)) return null;
  return pacific(new Date(t)).date;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const pad = (n: number) => String(n).padStart(2, "0");

/** "November 24, 2026", "Nov. 24, 2026" or "11/20/2026" as a day, or null. */
export function writtenDay(s: string): string | null {
  const m =
    /^\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(
      s,
    );
  if (m) {
    const mi = MONTHS.findIndex((x) =>
      x.startsWith(m[1].toLowerCase().slice(0, 3)),
    );
    const d = Number(m[2]);
    if (mi < 0 || d < 1 || d > 31) return null;
    return `${m[3]}-${pad(mi + 1)}-${pad(d)}`;
  }
  const n = /^\s*(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(s);
  if (n) {
    const [mo, d] = [Number(n[1]), Number(n[2])];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${n[3]}-${pad(mo)}-${pad(d)}`;
  }
  return null;
}

/** A URL for comparing pages: host without www, path without its last slash. */
function pageKey(u: string): string {
  try {
    const x = new URL(u);
    return `${x.hostname.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}`;
  } catch {
    return u;
  }
}

/** JSON-LD objects on the page, @graph flattened. */
function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(
    /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const walk = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") {
          const o = v as Record<string, unknown>;
          out.push(o);
          if (o["@graph"]) walk(o["@graph"]);
        }
      };
      walk(JSON.parse(m[1]));
    } catch {
      // Broken JSON-LD says nothing.
    }
  }
  return out;
}

const ARTICLE_TYPES = new Set([
  "Article",
  "NewsArticle",
  "WebPage",
  "BlogPosting",
]);

/** When the page itself says it was published, or null. */
export function publishedDayOf(
  html: string,
  main: string,
  url?: string,
): string | null {
  const meta =
    /<meta[^>]+(?:property|name)\s*=\s*["']article:published_time["'][^>]*>/i.exec(
      html,
    );
  if (meta) {
    const d = isoDay(attr(meta[0], "content"));
    if (d) return d;
  }
  if (url) {
    const here = pageKey(url);
    for (const o of jsonLd(html)) {
      const types = ([] as unknown[]).concat(o["@type"] ?? []);
      if (!types.some((t) => ARTICLE_TYPES.has(String(t)))) continue;
      const id = String(o.url ?? o["@id"] ?? "").replace(/#.*$/, "");
      const ofPage =
        pageKey(id) === here ||
        pageKey(
          String(
            (o.isPartOf as Record<string, unknown> | undefined)?.["@id"] ?? "",
          ).replace(/#.*$/, ""),
        ) === here;
      if (!ofPage || typeof o.datePublished !== "string") continue;
      const d = isoDay(o.datePublished);
      if (d) return d;
    }
  }
  // One "Posted on" line: the story's own. Several: a list of stories.
  const labels = main.match(
    /\b(?:posted on|date posted|published on|published)\b/gi,
  );
  if (labels?.length !== 1) return null;
  const posted =
    /\b(?:posted on|date posted|published on|published)\s*:?\s*([^|]{6,40})/i.exec(
      main,
    );
  return posted ? writtenDay(posted[1]) : null;
}

/** A page's main content, its headlines and publish day. */
export function mainPage(html: string, url?: string): MainPage {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ");
  let region =
    innerOf(clean, (t) => t === "main") ??
    innerOf(clean, (_, a) => /\brole\s*=\s*["']?main\b/i.test(a)) ??
    innerOf(clean, (t) => t === "article") ??
    innerOf(clean, (t) => t === "body") ??
    clean;
  // The article ends where the list of other stories begins.
  const more = MORE_NEWS.exec(region);
  if (more) region = region.slice(0, more.index);
  const body = withoutElements(region, isChrome);
  const main = pageText(body);
  // Where each heading starts in the main content: a date's year comes
  // from its own section ("2026-27 Calendar"), not elsewhere on the page.
  // One pass, linear even on broken HTML: a heading inside the last one
  // is skipped, one with no close ends the scan, and there are at most
  // MAX_HEADINGS.
  const headAt: number[] = [];
  const lower = body.toLowerCase();
  let from = 0;
  let closed = 0;
  let seen = 0;
  for (const h of body.matchAll(/<h([1-6])\b[^>]*>/gi)) {
    if (++seen > MAX_HEADINGS) break;
    if (h.index < closed) continue;
    const start = h.index + h[0].length;
    const end = lower.indexOf(`</h${h[1]}`, start);
    if (end < 0) break;
    closed = end;
    const text = pageText(body.slice(start, end));
    const at = text ? main.indexOf(text, from) : -1;
    if (at < 0) continue;
    headAt.push(at);
    from = at + text.length;
  }
  const h1 = innerOf(clean, (t) => t === "h1");
  const og = /<meta[^>]+property\s*=\s*["']og:title["'][^>]*>/i.exec(clean);
  const tt = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(clean)?.[1];
  const heads = [
    ...new Set(
      [h1, og ? attr(og[0], "content") : null, tt]
        .filter((x): x is string => !!x)
        .map((x) => pageText(x))
        .filter(Boolean),
    ),
  ];
  // Structured data lives in script tags: read it from the raw html.
  return {
    main,
    title: heads[0] ?? "",
    heads,
    headAt,
    publishedDay: publishedDayOf(html, main, url),
  };
}

/** A fingerprint of the main content (to tell a changed page). */
export function mainHash(main: string): string {
  return createHash("sha256").update(normalizeText(main)).digest("hex");
}
