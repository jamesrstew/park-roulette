import type { ReelItem, ReelSpec } from "./spec";

/**
 * The list reel ("This weekend with kids", docs/reels.md "The list
 * reel"): its numbers, its words and its checks. Every word on screen and
 * in the caption is made here from the events data, so nothing is ever
 * typed: the drafter (lib/reels/list.ts) writes them, and renderProblems
 * (spec.ts) makes them again and refuses any difference. Pure, and a
 * leaf (only type imports), so spec.ts can use it.
 */

export const LIST = {
  /** Fewer than this: no reel this week (the drafter's exit 3). */
  minEvents: 6,
  maxEvents: 15,
  perPage: 5,
  /** The panel's content height (y 372..1556, less 36 px padding each side). */
  contentHeight: 1112,
  /** Over 15 events: at most this many weekly regulars, and per day. */
  seriesCap: 5,
  dayCap: 6,
  /** Events whose youngest age is this or older aren't for little kids. */
  teenAge: 13,
  hookSeconds: 2,
  endSeconds: 4.5,
  capSeconds: 45,
  /** The page leaves with a crayon wipe this long. */
  wipeSeconds: 0.25,
  /** The end card's last moments cross-fade into the hook (the loop). */
  loopSeconds: 0.3,
} as const;

/** The safe zone for a list reel's ink (x0, y0, x1, y1). */
export const LIST_SAFE = [96, 262, 904, 1556] as const;

/** A page holds 1.6 s plus 1.5 s per event, 5 s to 9.1 s. */
export const pageSeconds = (events: number) =>
  +Math.min(9.1, Math.max(5, 1.6 + 1.5 * events)).toFixed(2);

/** The whole reel: the hook, each page and the end card. */
export const listSeconds = (pageSizes: readonly number[]) =>
  +(
    LIST.hookSeconds +
    pageSizes.reduce((s, n) => s + pageSeconds(n), 0) +
    LIST.endSeconds
  ).toFixed(2);

const MONTHS3 = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const DAY3 = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAY_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const parts = (day: string) => day.split("-").map(Number);
const md = (day: string) => `${MONTHS3[parts(day)[1] - 1]} ${parts(day)[2]}`;
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).getUTCDay() as number;
const plusDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** The weekend's dates: "Dec 4–6", "Jan 30–Feb 1". */
export function listDates(w: { from: string; to: string }): string {
  const [a, b] = [md(w.from), md(w.to)];
  return a.slice(0, 3) === b.slice(0, 3) ? `${a}–${b.slice(4)}` : `${a}–${b}`;
}

/** The weekend of a list reel's week (its Monday): Friday to Sunday. */
export const listWeekend = (week: string) => ({
  from: plusDays(week, 4),
  to: plusDays(week, 6),
});

/** A page's day chip: "Saturday Dec 6". */
export const dayChip = (day: string) => `${DAY_FULL[weekday(day)]} ${md(day)}`;

/** The ISO week number of a day (1..53): what rotates week to week. */
export function isoWeek(day: string): number {
  const d = new Date(`${day}T12:00:00Z`);
  const thu = new Date(d);
  thu.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const jan4 = new Date(Date.UTC(thu.getUTCFullYear(), 0, 4, 12));
  return (
    1 +
    Math.round(
      ((thu.getTime() - jan4.getTime()) / 86_400_000 -
        3 +
        ((jan4.getUTCDay() + 6) % 7)) /
        7,
    )
  );
}

/**
 * A when chip in caption case: "SAT 10 AM" is "Sat 10 am", and "ALL
 * WEEKEND · 11AM–4PM" is "all weekend 11am–4pm".
 */
export function softWhen(when: string): string {
  return when
    .replace(/ · /g, " ")
    .split(" ")
    .map((t) =>
      /^(MON|TUE|WED|THU|FRI|SAT|SUN)$/.test(t)
        ? t[0] + t.slice(1).toLowerCase()
        : t.toLowerCase(),
    )
    .join(" ");
}

const MULTI_DAY = /^(FRI|SAT|SUN|MON|TUE|WED|THU) (\+|to) /;

/** Is this event on every day of the weekend (Friday's page, and the footer)? */
export const isAllWeekend = (when: string) => /^ALL WEEKEND/.test(when);

/**
 * The time as a page shows it: on its own day's page the day goes ("SAT
 * 10 AM" on Saturday is "10 AM", and "SAT" alone is nothing), other days
 * in title case ("Sat + Sun 11 AM"), "All weekend · 11AM–5PM".
 */
export function screenWhen(when: string, pageDay: string): string {
  if (isAllWeekend(when)) return when.replace(/^ALL WEEKEND/, "All weekend");
  const day = DAY3[weekday(pageDay)];
  if (!MULTI_DAY.test(when) && when.split(" ")[0] === day)
    return when.slice(day.length).trim();
  return when.replace(
    /\b(MON|TUE|WED|THU|FRI|SAT|SUN)\b/g,
    (t) => t[0] + t.slice(1).toLowerCase(),
  );
}

/**
 * An event's meta line, best first: "10 AM · Central Library" on one line,
 * then the venue dropped for its town, then the same on two lines (the
 * time, then the place). The page takes the first that fits.
 */
export function metaOptions(
  i: Pick<ReelItem, "when" | "where" | "town">,
  pageDay: string,
): string[] {
  const w = screenWhen(i.when ?? "", pageDay);
  const places = [
    ...new Set([i.where ?? "", i.town ?? ""].filter((p) => p.trim())),
  ];
  const one = places.map((p) => (w ? `${w} · ${p}` : p));
  const two = w ? places.map((p) => `${w}\n${p}`) : [];
  return [...new Set([...one, ...two])];
}

/** Words a cut name never ends on. */
const JOINERS =
  /^(and|&|or|the|a|an|of|with|for|at|in|on|to|by|from|\+|-|–|—|w\/)$/i;

/**
 * A title's names, best first: the whole title, then the clean cuts the
 * weekend reel makes (before a ":" or "(" or " - ", or " at <venue>"),
 * then its leading words, longest first (never ending on "and", "the",
 * "with"...). Only ever the title's own words, never retitled.
 */
export function nameCuts(title: string): string[] {
  const t = title.trim().replace(/\s+/g, " ");
  const out = [t];
  for (const cut of [/\s*[:(|]/, / - | – /, / at /i]) {
    const head = t.split(cut)[0].trim();
    if (head.length >= 4) out.push(head);
  }
  const words = t.split(" ");
  for (let k = words.length - 1; k >= 2; k--) {
    const head = words
      .slice(0, k)
      .join(" ")
      .replace(/[\s:;,.(|–—-]+$/, "");
    const last = head.split(" ").at(-1) ?? "";
    const open = (head.match(/\(/g) ?? []).length;
    const shut = (head.match(/\)/g) ?? []).length;
    if (head.length >= 4 && !JOINERS.test(last) && open === shut)
      out.push(head);
  }
  return [...new Set(out)];
}

const joinAnd = (xs: readonly string[]) =>
  xs.length <= 1
    ? (xs[0] ?? "")
    : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

/**
 * The "All weekend:" footer on a later day's page, best first: every
 * all-weekend event's name, then fewer with "+ 2 more", then a count.
 */
export function footerOptions(names: readonly string[]): string[] {
  const n = names.length;
  if (!n) return [];
  const out = [`All weekend: ${joinAnd(names)}`];
  for (let k = n - 1; k >= 1; k--)
    out.push(`All weekend: ${names.slice(0, k).join(", ")} + ${n - k} more`);
  out.push(`Plus ${n} all weekend (on Friday's page)`);
  return out;
}

export const LIST_TITLE = "This weekend";
export const LIST_END = "Save this for Saturday.";
export const LIST_SEND = "Send it to your co-parent.";
export const LIST_FOLLOW = "New list every Thursday. Follow along.";

type Shown = Pick<
  ReelItem,
  "n" | "name" | "when" | "where" | "town" | "days" | "rank"
>;

const byRank = (a: Shown, b: Shown) =>
  (a.rank ?? a.n) - (b.rank ?? b.n) || a.n - b.n;

/** The list's towns, most events first (ties: the best-ranked first). */
export function townsOf(items: readonly Shown[]): string[] {
  const count = new Map<string, number>();
  const sorted = [...items].sort(byRank);
  for (const i of sorted)
    if (i.town) count.set(i.town, (count.get(i.town) ?? 0) + 1);
  const first = (t: string) => sorted.findIndex((i) => i.town === t);
  return [...count.keys()].sort(
    (a, b) => count.get(b)! - count.get(a)! || first(a) - first(b),
  );
}

/** The hook under the big count: "kid things in Bend\nthis weekend". */
export const listHook = (items: readonly Shown[]) =>
  `kid things in ${townsOf(items)[0] ?? "Central Oregon"}\nthis weekend`;

const TOWN_TAGS: Record<string, string> = {
  redmond: "#redmondoregon",
  sisters: "#sistersoregon",
  sunriver: "#sunriveroregon",
  "la pine": "#lapineoregon",
  madras: "#madrasoregon",
  prineville: "#prinevilleoregon",
};

/** The fifth hashtag: a town that's in the list, or #bendkids, in turn. */
export function townTag(towns: readonly string[], week: string): string {
  const tags = [
    ...new Set(
      towns
        .map((t) => TOWN_TAGS[t.trim().toLowerCase()])
        .filter((t): t is string => !!t),
    ),
    "#bendkids",
  ];
  return tags[isoWeek(week) % tags.length];
}

/** The caption's first line: under 125 characters, the towns in the list. */
export function captionHead(
  count: number,
  towns: readonly string[],
  dates: string,
): string {
  for (const k of [3, 2, 1]) {
    const named = towns.slice(0, k);
    const where =
      towns.length > k
        ? `${named.join(", ")} and nearby towns`
        : joinAnd(named);
    const line = `${count} things to do with kids this weekend in ${where} (${dates}).`;
    if (line.length < 125) return line;
  }
  return `${count} things to do with kids this weekend (${dates}).`;
}

const CAPTION_TAIL = [
  "Times and places are from each event's own page. Plans change, so check before you go.",
  "Every kids' event, every Thursday: link in bio.",
  "Save this, and send it to your co-parent.",
];
export const CAPTION_MORE = "...and more in the newsletter";
const CAPTION_MAX = 2200;

/** One event's caption line, from its data: "Family Story Time: Sat 10:30 am, Central Library". */
export const listLine = (i: Pick<ReelItem, "name" | "when" | "where">) =>
  `${i.name}: ${softWhen(i.when ?? "")}${i.where ? `, ${i.where}` : ""}`;

/**
 * The caption, all from data: the count and towns, then the list by
 * day, then where the facts come from, the newsletter and the send, then
 * 5 hashtags. Over Instagram's 2,200 characters, the lowest-ranked lines
 * go and "...and more in the newsletter" says so.
 */
export function listCaption(o: {
  week: string;
  items: readonly Shown[];
}): string {
  const w = listWeekend(o.week);
  const towns = townsOf(o.items);
  const head = captionHead(o.items.length, towns, listDates(w));
  const tags = `#bendoregon #centraloregon #thingstodoinbend #bendmoms ${townTag(towns, o.week)}`;
  const shown = [...o.items].sort((a, b) => a.n - b.n);
  const build = (keep: ReadonlySet<number>) => {
    const days: string[] = [];
    for (const i of shown)
      if (keep.has(i.n) && !days.includes(i.days?.[0] ?? ""))
        days.push(i.days?.[0] ?? "");
    const list = days.flatMap((d) => [
      `${DAY_FULL[weekday(d)]}, ${md(d)}`,
      ...shown.filter((i) => keep.has(i.n) && i.days?.[0] === d).map(listLine),
    ]);
    const cut = keep.size < shown.length;
    return [
      head,
      "",
      ...list,
      ...(cut ? [CAPTION_MORE] : []),
      "",
      ...CAPTION_TAIL,
      "",
      tags,
    ].join("\n");
  };
  const keep = new Set(shown.map((i) => i.n));
  const worst = [...o.items].sort(byRank).reverse();
  let text = build(keep);
  for (const i of worst) {
    if (text.length <= CAPTION_MAX) break;
    keep.delete(i.n);
    text = build(keep);
  }
  return text;
}

const KEYWORDS = [
  "ukulele happy",
  "playful acoustic",
  "whistle cheerful",
  "glockenspiel playful",
  "acoustic sunny",
];

/**
 * The week's music search, in turn (December 1 to 24, every other week
 * is "holiday instrumental").
 */
export function musicKeyword(week: string): string {
  const fri = listWeekend(week).from;
  const [, m, d] = parts(fri);
  const wk = isoWeek(fri);
  if (m === 12 && d <= 24 && wk % 2 === 0) return "holiday instrumental";
  return KEYWORDS[wk % KEYWORDS.length];
}

/** Crayons for the cover, one a week (src/lib/crayons.ts). */
export const WEEK_COLORS = [
  "#e5432f",
  "#2f78d4",
  "#3aa35b",
  "#8a5cc6",
  "#f58a2c",
  "#e0559b",
];

/** The cover's crayon and doodle: both change week to week. */
export function coverLook(spec: Pick<ReelSpec, "week" | "items">): {
  color: string;
  icon: string;
} {
  const wk = isoWeek(listWeekend(spec.week ?? "2026-01-05").from);
  const icons = [...new Set([...spec.items].sort(byRank).map((i) => i.icon))];
  return {
    color: WEEK_COLORS[wk % WEEK_COLORS.length],
    icon: icons[wk % icons.length] ?? "calendar",
  };
}

/**
 * Which B-roll clip plays under each segment (the hook, each page, the
 * end card): one per segment, the first clip turning over by ISO week,
 * never the same clip twice in a row, and the end card on the hook's
 * clip so the replay reads as one video.
 */
export function brollOrder(
  clips: readonly string[],
  week: string,
  segments: number,
): string[] {
  if (!clips.length) return [];
  const ids = [...clips].sort();
  const n = ids.length;
  const start = isoWeek(listWeekend(week).from) % n;
  const out = [ids[start]];
  for (let k = 1; k < segments - 1; k++) {
    let next = ids[(start + k) % n];
    // The last page sits next to the end card (the hook's clip).
    if (n > 2 && k === segments - 2 && next === ids[start])
      next = ids[(start + k + 1) % n];
    if (n > 1 && next === out.at(-1)) next = ids[(ids.indexOf(next) + 1) % n];
    out.push(next);
  }
  if (segments > 1) out.push(ids[start]);
  return out;
}

/** The day chips' highlights, by the day's place in the weekend. */
const DAY_COLORS = ["#e5432f", "#2f78d4", "#3aa35b", "#8a5cc6"];

/** The cover's 3:4 crop (the profile grid): everything stays in it. */
export const COVER_SAFE = [0, 240, 1080, 1680] as const;

/**
 * What the list template (scripts/reels/list.html) draws, all from the
 * spec: the header, each page's day chip, events and footer, the hook,
 * the end card and the cover.
 */
export function listView(spec: ReelSpec) {
  const w = listWeekend(spec.week ?? "2026-01-05");
  const days = [w.from, plusDays(w.from, 1), w.to];
  const byN = new Map(spec.items.map((i) => [i.n, i]));
  return {
    title: LIST_TITLE,
    dates: spec.sub,
    count: String(spec.items.length),
    hook: spec.hook,
    end: spec.end.replace(" for ", "\nfor "),
    send: LIST_SEND,
    follow: LIST_FOLLOW.replace(". ", ".\n"),
    endIcon: "crayon",
    pages: (spec.pages ?? []).map((p) => ({
      chip: dayChip(p.day),
      color: DAY_COLORS[Math.max(0, days.indexOf(p.day))],
      footer: p.footer ?? "",
      items: p.items.map((n) => {
        const it = byN.get(n);
        return {
          name: it?.name ?? "",
          meta: it?.meta ?? "",
          icon: it?.icon ?? "",
        };
      }),
    })),
    cover: coverLook(spec),
  };
}
export type ListView = ReturnType<typeof listView>;

/** A page of a list reel, as the spec stores it. */
export type ListPage = { day: string; items: number[]; footer?: string };

/**
 * Everything that stops a list reel, in words: it must be exactly what
 * the drafter makes from its own items (the title, dates, hook, end,
 * caption and song search), its items whole (raw data and what's shown),
 * and its pages in order, within 5 events each and 45 seconds in all.
 * The pages' measured fit is checked by the render, in Chrome.
 */
export function listProblems(
  spec: ReelSpec,
  isIcon: (name: string) => boolean,
): string[] {
  const out: string[] = [];
  if (!spec.week) return ["a list reel needs its week"];
  const w = listWeekend(spec.week);
  const want = {
    title: LIST_TITLE,
    sub: listDates(w),
    hook: listHook(spec.items),
    end: LIST_END,
    caption: listCaption({ week: spec.week, items: spec.items }),
    songMood: musicKeyword(spec.week),
  };
  for (const k of Object.keys(want) as (keyof typeof want)[])
    if (spec[k] !== want[k])
      out.push(
        k === "caption"
          ? "caption isn't the one its events make (draft it again; never edit a list reel by hand)"
          : `${k} must be "${want[k]}" (made from data)`,
      );
  const n = spec.items.length;
  if (n < LIST.minEvents || n > LIST.maxEvents)
    out.push(
      `a list reel has ${LIST.minEvents} to ${LIST.maxEvents} events (this has ${n})`,
    );
  const ranks = spec.items
    .map((i) => i.rank)
    .sort((a, b) => (a ?? 0) - (b ?? 0));
  if (ranks.some((r, i) => r !== i + 1))
    out.push(`each event needs its rank, 1..${n} once each`);

  const days = [w.from, plusDays(w.from, 1), w.to];
  const allWk = spec.items
    .filter((i) => isAllWeekend(i.when ?? ""))
    .sort((a, b) => a.n - b.n);
  const pages = spec.pages ?? [];
  if (!pages.length) out.push("a list reel needs its pages (draft it again)");
  const seen: number[] = [];
  const firstDay = pages[0]?.day;
  for (const [p, page] of pages.entries()) {
    const at = `page ${p + 1}`;
    if (!days.includes(page.day))
      out.push(`${at}: ${page.day} isn't a day of its weekend`);
    if (p && page.day < pages[p - 1].day)
      out.push(`${at}: the pages go in day order`);
    if (page.items.length > LIST.perPage)
      out.push(
        `${at} has ${page.items.length} events (at most ${LIST.perPage})`,
      );
    seen.push(...page.items);
    const footer =
      page.day !== firstDay && allWk.length
        ? footerOptions(allWk.map((i) => i.name))
        : [];
    if (footer.length ? !footer.includes(page.footer ?? "") : page.footer)
      out.push(
        footer.length
          ? `${at}: its footer must name the all-weekend events (from data)`
          : `${at}: only a later day's page has an "All weekend:" footer`,
      );
    for (const m of page.items) {
      const it = spec.items.find((i) => i.n === m);
      if (it && it.days?.[0] !== page.day)
        out.push(`${at}: #${m} ${it.name} belongs on ${it.days?.[0]}'s page`);
    }
  }
  if (seen.join() !== spec.items.map((_, i) => i + 1).join())
    out.push(
      `the pages must show events 1..${n} once each, in order (got ${seen.join(", ")})`,
    );
  const secs = listSeconds(pages.map((p) => p.items.length));
  if (secs > LIST.capSeconds)
    out.push(`it runs ${secs} s (at most ${LIST.capSeconds})`);

  for (const it of spec.items) {
    const at = `#${it.n} ${it.name || "(no name)"}`;
    if (it.kind !== "event") out.push(`${at}: a list reel's items are events`);
    for (const k of ["slug", "when", "where", "town", "asListed"] as const)
      if (!it[k]?.trim())
        out.push(`${at}: needs "${k}" (from the events data, never typed)`);
    if (!it.days?.length || it.days.some((d) => !days.includes(d)))
      out.push(`${at}: its days must be days of its weekend (from data)`);
    if (it.say || it.sayKid !== undefined)
      out.push(`${at}: a list reel has no written lines`);
    if (!isIcon(it.icon)) out.push(`${at}: icon "${it.icon}" isn't in the kit`);
    if (it.asListed && !nameCuts(it.asListed).includes(it.name))
      out.push(
        `${at}: name must be its title or a cut of it ("${it.asListed}"); never retitled`,
      );
    if (it.days?.[0] && !metaOptions(it, it.days[0]).includes(it.meta ?? ""))
      out.push(
        `${at}: meta "${it.meta ?? ""}" isn't made from its time and place`,
      );
  }
  return out;
}
