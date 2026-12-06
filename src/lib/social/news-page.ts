import { createHash } from "node:crypto";
import { pacific } from "@/lib/news/time";
import { normalizeText, pageText } from "@/lib/news/validate";

/**
 * A primary source's page as Bend family news reads it: only its main
 * content (never the menus, header, footer or sidebars, where a site lists
 * every facility and every program), its headline, and when the page says
 * it was published. Quotes must be found in the main content, so nobody
 * can "prove" a closure from a footer's facility list. Pure.
 */

export type MainPage = {
  /** The main content as plain text (lib/news/validate.ts pageText). */
  main: string;
  /** The page's h1, else its <title>. */
  title: string;
  /**
   * The Pacific day the page says it was published: article:published_time,
   * JSON-LD datePublished, itemprop datePublished, or a "Posted on" /
   * "Published" line in the main content. Null when it says none.
   */
  publishedDay: string | null;
};

const TAG = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g;
/** Elements that never hold an article's words. */
const CHROME_TAGS = new Set(["nav", "header", "footer", "aside", "form"]);
const CHROME_ROLES =
  /\brole\s*=\s*["']?(navigation|banner|contentinfo|complementary|search|menu|menubar)\b/i;
/** Class or id words that mark site chrome (whole tokens). */
const CHROME_TOKEN =
  /^(nav|navbar|navigation|subnav|menu|menus|mega-?menu|footer|site-footer|site-header|header|masthead|sidebar|breadcrumbs?|share|sharing|social|cookies?|cookie-banner|skip-link|skip|widget|widgets|related|related-posts|pagination|post-navigation|toolbar|search|alert-bar|tags?)$|^(menu|nav|social|cookie|skip|widget|footer)[-_]/i;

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
  return tokens.some((t) => CHROME_TOKEN.test(t));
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
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  // A bare date is that day, not UTC midnight's Pacific day before.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s.trim())) return s.trim();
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

/** "November 24, 2026" or "Nov. 24, 2026" as a day, or null. */
function longDay(s: string): string | null {
  const m =
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(
      s,
    );
  if (!m) return null;
  const mi = MONTHS.findIndex((x) =>
    x.startsWith(m[1].toLowerCase().slice(0, 3)),
  );
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** When the page itself says it was published, or null. */
export function publishedDayOf(html: string, main: string): string | null {
  const meta =
    /<meta[^>]+(?:property|name)\s*=\s*["'](?:article:published_time|og:published_time|date|dc\.date|pubdate)["'][^>]*>/i.exec(
      html,
    );
  if (meta) {
    const d = isoDay(attr(meta[0], "content"));
    if (d) return d;
  }
  const ld = /"datePublished"\s*:\s*"([^"]+)"/.exec(html);
  if (ld) {
    const d = isoDay(ld[1]);
    if (d) return d;
  }
  const item = /<[^>]+itemprop\s*=\s*["']datePublished["'][^>]*>/i.exec(html);
  if (item) {
    const d = isoDay(attr(item[0], "datetime") || attr(item[0], "content"));
    if (d) return d;
  }
  const posted =
    /\b(?:posted(?: on)?|published(?: on)?)\s*:?\s*([^.|]{6,40})/i.exec(main);
  return posted ? longDay(posted[1]) : null;
}

/** A page's main content, headline and publish day. */
export function mainPage(html: string): MainPage {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ");
  const region =
    innerOf(clean, (t) => t === "main") ??
    innerOf(clean, (_, a) => /\brole\s*=\s*["']?main\b/i.test(a)) ??
    innerOf(clean, (t) => t === "article") ??
    innerOf(clean, (t) => t === "body") ??
    clean;
  const main = pageText(withoutElements(region, isChrome));
  const h1 = innerOf(clean, (t) => t === "h1");
  const title = pageText(
    h1 ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(clean)?.[1] ?? "",
  );
  // Structured data lives in script tags: read it from the raw html.
  return { main, title, publishedDay: publishedDayOf(html, main) };
}

/** A fingerprint of the main content (to tell a changed page). */
export function mainHash(main: string): string {
  return createHash("sha256").update(normalizeText(main)).digest("hex");
}
