import { mediaEvergreen, mediaInSeason, outingMonths } from "../season";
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
  /** The panel's content height (y 352..1556, less 36 px padding each side). */
  contentHeight: 1132,
  /** Other towns fill the list only while it's under this (Bend first). */
  target: 8,
  /** Events whose youngest age is this or older aren't for little kids. */
  teenAge: 13,
  /** The hook holds 3 s (James, 2026-12-02: a second longer to read). */
  hookSeconds: 3,
  endSeconds: 4.5,
  capSeconds: 45,
  /** The page leaves with a crayon wipe this long. */
  wipeSeconds: 0.25,
  /** The hook's circle scribbles itself on from 0.3 s, over 0.3 s. */
  circleAt: 0.3,
  circleSeconds: 0.3,
} as const;

/**
 * Titles whose meaning a cut could hide, or that aren't for little kids:
 * never on the list ("Holiday Bazaar - CANCELED", "Teen Night (Ages
 * 13-18 only)", "Wine Walk (21+)").
 */
export const LIST_MEANING =
  /cancel|postpon|sold out|\bfull\b|members only|adults|21\+|ages? 1[3-9]|teens? only/i;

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

/** Is this event on every day of the weekend (it sits on Friday's page)? */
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
 * Venues whose names run long, as people say them (shown only: the raw
 * venue and where stay as stored, for publish's recheck).
 */
const VENUE_SHORT: Record<string, string> = {
  "teal tea + art lounge": "TEAL Art Lounge",
  "old mill district center plaza": "Old Mill District",
  "the lodge at sunriver resort": "Sunriver Lodge",
  "sunriver resort lodge": "Sunriver Lodge",
  "downtown bend public library": "Downtown Library",
  "deschutes public library - downtown bend": "Downtown Library",
  "high desert museum": "High Desert Museum",
  "bend park and recreation district": "Bend Parks",
};

/** A venue as a place line shows it: its short name, or its head before " - " or ",". */
export function shortVenue(name: string): string {
  const n = name.trim();
  return VENUE_SHORT[n.toLowerCase()] ?? n.split(/ - | – |, /)[0].trim();
}

/**
 * The places an event's line may print, best first: the stored chip
 * (when it's more than the town), then the venue's short name (with its
 * town outside Bend, when that isn't in it), then the town.
 */
export function placeOptions(
  i: Pick<ReelItem, "where" | "town" | "venue">,
): string[] {
  const town = (i.town ?? "").trim();
  const bend = town.toLowerCase() === "bend";
  const withTown = (p: string) =>
    !town || bend || p.toLowerCase().includes(town.toLowerCase())
      ? p
      : `${p}, ${town}`;
  const where = (i.where ?? "").trim();
  const v = i.venue ? shortVenue(i.venue) : "";
  const out = [
    ...(where && where !== town ? [where] : []),
    ...(v.length >= 4 && v.toLowerCase() !== town.toLowerCase()
      ? [withTown(v), v]
      : []),
    town,
  ];
  return [...new Set(out.filter((p) => p.trim()))];
}

/**
 * An event's meta line, best first: "10 AM · Central Library" on one line,
 * then a shorter place (the venue's short name, then its town), then the
 * same on two lines (the time, then the place). The page takes the first
 * that fits.
 */
export function metaOptions(
  i: Pick<ReelItem, "when" | "where" | "town" | "venue">,
  pageDay: string,
): string[] {
  const w = screenWhen(i.when ?? "", pageDay);
  const places = placeOptions(i);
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

/**
 * A title's names in the order a page tries them: as nameCuts, except a
 * title that ends " at <its place>" tries the cut before it first (the
 * place line already says where: "Sugar Plum Sunday at Anthropologie").
 */
export function nameOrder(title: string, places: readonly string[]): string[] {
  const cuts = nameCuts(title);
  const m = / at (.+)$/i.exec(title.trim());
  const at = m?.[1].trim().toLowerCase();
  if (
    !at ||
    !places.some((p) => {
      const q = p.trim().toLowerCase();
      return q && (q.startsWith(at) || at.startsWith(q));
    })
  )
    return cuts;
  const head = title.trim().slice(0, m!.index).trim();
  return cuts.includes(head) ? [head, ...cuts.filter((c) => c !== head)] : cuts;
}

const joinAnd = (xs: readonly string[]) =>
  xs.length <= 1
    ? (xs[0] ?? "")
    : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

export const LIST_TITLE = "This weekend";
export const LIST_END = "Save this for the weekend.";
export const LIST_SEND = "Send it to a friend.";
export const LIST_FOLLOW = "New list every Thursday. Follow along.";

type Shown = Pick<
  ReelItem,
  | "n"
  | "name"
  | "when"
  | "where"
  | "town"
  | "venue"
  | "days"
  | "rank"
  | "eventKind"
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

/**
 * The hook under the big count: "kid things in Bend\nthis weekend" when
 * every event is in Bend, else "kid things around\nBend this weekend".
 */
export function listHook(items: readonly Shown[]): string {
  const towns = townsOf(items);
  const town = towns[0] ?? "Central Oregon";
  return towns.length === 1
    ? `kid things in ${town}\nthis weekend`
    : `kid things around\n${town} this weekend`;
}

/** What draws people in: an annual event, then a one-off, then a regular. */
const APPEAL = { annual: 0, one_off: 1, series: 2 } as const;

/**
 * The hook's teaser, best first. Events in order of appeal (annual
 * events, then one-offs, then weekly regulars, by rank within each); two
 * of the first four by name and a count ("Letters to Santa, Menorah
 * Lighting + 13 more"), the most appealing pair first, then the first
 * one alone and a count. The names are the ones on the pages; the page
 * takes the first that fits (a pair breaks after its comma, each name on
 * its own line).
 */
export function teaserOptions(items: readonly Shown[]): string[] {
  const appeal = (i: Shown) => APPEAL[i.eventKind ?? "series"];
  const top = [...items]
    .sort((a, b) => appeal(a) - appeal(b) || byRank(a, b))
    .map((i) => i.name);
  const n = top.length;
  if (n < 2) return [];
  const more = (k: number) => (n > k ? ` + ${n - k} more` : "");
  const pairs: string[] = [];
  for (let a = 0; a < Math.min(4, n); a++)
    for (let b = a + 1; b < Math.min(4, n); b++)
      pairs.push(`${top[a]}, ${top[b]}${more(2)}`);
  return [...pairs, `${top[0]}${more(1)}`];
}

const TOWN_TAGS: Record<string, string> = {
  redmond: "#redmondoregon",
  sisters: "#sistersoregon",
  sunriver: "#sunriveroregon",
  "la pine": "#lapineoregon",
  madras: "#madrasoregon",
  prineville: "#prinevilleoregon",
};

/** The caption's four fixed hashtags (approved by James, 2026-12-02). */
export const CAPTION_TAGS =
  "#bendoregon #centraloregon #thingstodoinbend #bendkids";

/**
 * The fifth hashtag: one of the list's other towns' tags, turning over
 * by ISO week (#centraloregonkids when the list has no other town).
 */
export function townTag(towns: readonly string[], week: string): string {
  const tags = [
    ...new Set(
      towns
        .map((t) => TOWN_TAGS[t.trim().toLowerCase()])
        .filter((t): t is string => !!t),
    ),
  ];
  return tags.length ? tags[isoWeek(week) % tags.length] : "#centraloregonkids";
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
  "Our free Thursday newsletter has every kids' event: link in bio.",
  "Save this, and send it to a friend.",
];
export const CAPTION_MORE = "...and more in the newsletter";
const CAPTION_MAX = 2200;

/**
 * One event's caption line under its day, from its data, cased like the
 * screen: "Family Story Time: 10:30 AM, Central Library". A name that
 * already has ": " takes an en dash instead ("The Winter Lantern: Legend
 * of Caerwyn – Sat + Sun, Tower Theatre"); "All weekend" stands in for a
 * time, and a missing time is left off.
 */
export function listLine(i: Shown): string {
  const w = screenWhen(i.when ?? "", i.days?.[0] ?? "");
  const place = placeOptions(i)[0] ?? "";
  const sep = i.name.includes(": ") ? " – " : ": ";
  return `${i.name}${sep}${[w, place].filter(Boolean).join(", ")}`;
}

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
  const tags = `${CAPTION_TAGS} ${townTag(towns, o.week)}`;
  const shown = [...o.items].sort((a, b) => a.n - b.n);
  const build = (keep: ReadonlySet<number>) => {
    const days: string[] = [];
    for (const i of shown)
      if (keep.has(i.n) && !days.includes(i.days?.[0] ?? ""))
        days.push(i.days?.[0] ?? "");
    const list = days.flatMap((d) => [
      "",
      `${DAY_FULL[weekday(d)]}, ${md(d)}`,
      ...shown.filter((i) => keep.has(i.n) && i.days?.[0] === d).map(listLine),
    ]);
    const cut = keep.size < shown.length;
    return [
      head,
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

/**
 * Upbeat searches (James, December 15, 2026: the music was "really low
 * energy"). Each was tried on our account's library that day.
 */
export const KEYWORDS = [
  "upbeat",
  "feel good",
  "fun energetic",
  "good vibes",
  "party",
];
/** December 1 to 24's upbeat holiday search (swing and disco carols). */
export const HOLIDAY_KEYWORD = "jingle bell rock";

/**
 * The week's music search, in turn (December 1 to 24, every other week
 * is HOLIDAY_KEYWORD).
 */
export function musicKeyword(week: string): string {
  const fri = listWeekend(week).from;
  const [, m, d] = parts(fri);
  const wk = isoWeek(fri);
  if (m === 12 && d <= 24 && wk % 2 === 0) return HOLIDAY_KEYWORD;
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

/** The cover: this week's crayon, and the best-ranked event's doodle. */
export function coverLook(spec: Pick<ReelSpec, "week" | "items">): {
  color: string;
  icon: string;
} {
  const wk = isoWeek(listWeekend(spec.week ?? "2026-01-05").from);
  return {
    color: WEEK_COLORS[wk % WEEK_COLORS.length],
    icon: [...spec.items].sort(byRank)[0]?.icon ?? "star",
  };
}

/**
 * The approved clips a reel may use, by their manifest `season` (lib/season
 * mediaMonths): the evergreen pairing reel only "any" clips (no tag is
 * "any"); the list reel the clips in season on every day of its weekend
 * (`months`). An "any" clip always fits, so the "any" clips are the
 * fallback by themselves; with none of those and nothing in season,
 * every clip, as before, with a note to log. Never fails a render.
 */
export function seasonalClips(
  clips: readonly { id: string; season?: unknown }[],
  want: "evergreen" | readonly number[],
): { ids: string[]; note: string | null } {
  const any = clips.filter((c) => mediaEvergreen(c.season));
  const fit =
    want === "evergreen"
      ? any
      : clips.filter((c) => mediaInSeason(c.season, want));
  if (fit.length) return { ids: fit.map((c) => c.id), note: null };
  return {
    ids: clips.map((c) => c.id),
    note: 'No B-roll clip is in season and none is "any": using every approved clip.',
  };
}

/** The months a list reel's weekend covers (its Friday's weekend days). */
export const listMonths = (week: string) =>
  outingMonths(listWeekend(week).from);

/**
 * The reel's one B-roll clip (the hook, every page and the end card),
 * turning over by ISO week across the approved clips, so reels vary
 * week to week and the replay's cut lands on the same scene.
 */
export function brollClip(clips: readonly string[], week: string): string {
  const ids = [...clips].sort();
  return ids[isoWeek(listWeekend(week).from) % ids.length];
}

/**
 * The pairing reel's backdrop: one clip a beat (the hook, each card, the
 * end card), each cut landing on a card's deal. The hook takes the clip
 * half the approved list away from that week's list reel's, and the end
 * card the same clip again, so the replay's cut lands on the same scene;
 * the cards turn over through the other clips, and when there are more
 * cards than clips (only once every other clip has had a card), a clip
 * comes back flipped and from a later point (`copy`: how many times it
 * was used before; the renderer starts that far in; `mirror`).
 * `beats`: each beat's frames, in order.
 */
export function brollCuts(
  clips: readonly string[],
  week: string,
  beats: readonly number[],
): { clip: string; frames: number; copy: number; mirror: boolean }[] {
  const ids = [...clips].sort();
  const hook =
    ids[
      (isoWeek(listWeekend(week).from) + Math.floor(ids.length / 2)) %
        ids.length
    ];
  const at = ids.indexOf(hook);
  const others = [...ids.slice(at + 1), ...ids.slice(0, at)];
  const pool = others.length ? others : [hook];
  const used = new Map<string, number>([[hook, 1]]);
  return beats.map((frames, i) => {
    if (i === 0 || i === beats.length - 1)
      return { clip: hook, frames, copy: 0, mirror: false };
    const clip = pool[(i - 1) % pool.length];
    const copy = used.get(clip) ?? 0;
    used.set(clip, copy + 1);
    // A clip that comes back is flipped too, so it never reads as the
    // same shot.
    return { clip, frames, copy, mirror: copy > 0 };
  });
}

/**
 * How a clip covers a reel longer than itself, at real speed: copies
 * laid end to end, each cross-fading its head over the last one's tail
 * (fade seconds), so a seam never stutters or repeats a frame. Returns
 * each copy's start in the joined video; one copy when the clip is long
 * enough.
 */
export function brollLoop(
  clipSeconds: number,
  reelSeconds: number,
  fade = 0.7,
): number[] {
  const step = clipSeconds - fade;
  if (step <= 0) throw new Error("the clip is shorter than its cross-fade");
  const out = [0];
  while (out.at(-1)! + clipSeconds < reelSeconds)
    out.push(+(out.length * step).toFixed(4));
  return out;
}

/** The day chips' highlights, by the day's place in the weekend. */
const DAY_COLORS = ["#e5432f", "#2f78d4", "#3aa35b", "#8a5cc6"];

/** The cover's 3:4 crop (the profile grid): everything stays in it. */
export const COVER_SAFE = [0, 240, 1080, 1680] as const;

/**
 * What the list template (scripts/reels/list.html) draws, all from the
 * spec: the header, each page's day chip and events, the hook and its
 * teaser, the end card and the cover.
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
    teaser: spec.teaser ?? "",
    end: spec.end.replace(" for ", "\nfor "),
    send: LIST_SEND.replace(" it to ", " it\nto "),
    follow: LIST_FOLLOW.replace(". ", ".\n"),
    endIcon: "crayon",
    pages: (spec.pages ?? []).map((p) => ({
      chip: dayChip(p.day),
      color: DAY_COLORS[Math.max(0, days.indexOf(p.day))],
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
export type ListPage = { day: string; items: number[] };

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
    teaser: spec.teaser,
    end: LIST_END,
    caption: listCaption({ week: spec.week, items: spec.items }),
    songMood: musicKeyword(spec.week),
  };
  if (!teaserOptions(spec.items).includes(spec.teaser ?? ""))
    out.push("teaser must name the best-ranked events (made from data)");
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
  const ns = spec.items.map((i) => i.n).sort((a, b) => a - b);
  if (ns.some((m, i) => m !== i + 1))
    out.push(`items must be numbered 1..${n} once each (got ${ns.join(", ")})`);
  const slugs = spec.items.map((i) => i.slug);
  for (const [i, slug] of slugs.entries())
    if (slug && slugs.indexOf(slug) !== i)
      out.push(`the event "${slug}" is on the list twice`);

  const days = [w.from, plusDays(w.from, 1), w.to];
  const pages = spec.pages ?? [];
  if (!pages.length) out.push("a list reel needs its pages (draft it again)");
  const seen: number[] = [];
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
    const icons = page.items.map(
      (m) => spec.items.find((i) => i.n === m)?.icon,
    );
    if (new Set(icons).size !== icons.length)
      out.push(`${at}: a doodle is on it twice`);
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
    for (const k of [
      "slug",
      "when",
      "where",
      "town",
      "venue",
      "asListed",
    ] as const)
      if (!it[k]?.trim())
        out.push(`${at}: needs "${k}" (from the events data, never typed)`);
    if (!it.days?.length || it.days.some((d) => !days.includes(d)))
      out.push(`${at}: its days must be days of its weekend (from data)`);
    if (!it.eventKind)
      out.push(`${at}: needs "eventKind" (from the events data)`);
    if (it.say || it.sayKid !== undefined)
      out.push(`${at}: a list reel has no written lines`);
    if (!isIcon(it.icon)) out.push(`${at}: icon "${it.icon}" isn't in the kit`);
    if (
      it.asListed &&
      it.name !== it.asListed &&
      LIST_MEANING.test(it.asListed) &&
      !LIST_MEANING.test(it.name)
    )
      out.push(
        `${at}: its name hides what its title says ("${it.asListed}"): such an event isn't on the list`,
      );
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
