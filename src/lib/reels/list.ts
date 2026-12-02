import { type EventRow, titleStem, venueKey } from "@/lib/events/model";
import {
  eventChips,
  eventIcons,
  rankedWeekend,
  scheduledDays,
  weekOfWeekend,
} from "./events";
import {
  footerOptions,
  isAllWeekend,
  LIST,
  LIST_END,
  LIST_TITLE,
  listCaption,
  listDates,
  listHook,
  type ListPage,
  listSeconds,
  metaOptions,
  musicKeyword,
  nameCuts,
} from "./list-format";
import type { ReelItem, ReelSpecInput } from "./spec";

/**
 * The list reel's drafter ("This weekend with kids", docs/reels.md "The
 * list reel"): which of the weekend's events, how they're cut to fit, and
 * how they fill pages. Fully deterministic, with no writer: the measuring
 * (real fonts, in Chrome) comes in as `measure`, so the choices are
 * tested here. Pure.
 */

/** A weekend event for the list, with its raw data values. */
export type ListEvent = {
  slug: string;
  asListed: string;
  when: string;
  where: string;
  town: string;
  /** The weekend days it's scheduled on (its page is the first). */
  days: string[];
  icon: string;
  kind: EventRow["kind"];
  /** 1 is the best. */
  rank: number;
  /** Its first weekend day and start ("2026-12-0510:30"), for ordering. */
  firstAt: string;
};

const TOWN_SLOTS = [/^redmond$/i, /^sisters$/i, /^(sunriver|la pine)$/i];

/** Too old for this list: the youngest age printed is 13 or more. */
const teensUp = (row: EventRow) =>
  (row.data.ages?.range?.[0] ?? 0) >= LIST.teenAge;

/**
 * The list's events, best first: the newsletter's pool for the weekend,
 * ranked like the weekend reel (lib/reels/events.ts rankedWeekend), less
 * events for 13 and up, one per program (a title stem) and one per venue
 * on each page's day. Up to 15 all go; past that, at most 5 weekly
 * regulars and 6 a day, with a place kept for Redmond, Sisters and
 * Sunriver or La Pine when they have one, the rest by rank.
 */
export function listPicks(
  rows: readonly EventRow[],
  o: {
    now: Date;
    weekend: { from: string; to: string };
    parkNames?: ReadonlyMap<string, string>;
  },
): { events: ListEvent[]; pool: number; left: string[] } {
  const { order, pool, left } = rankedWeekend(rows, o);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const stems = new Set<string>();
  const venues = new Set<string>();
  const kept = order.filter((e) => {
    const row = bySlug.get(e.slug)!;
    if (teensUp(row)) {
      left.push(`${e.slug}: for ages ${row.data.ages_text ?? "13 and up"}`);
      return false;
    }
    const days = scheduledDays(row, o.weekend);
    const s = titleStem(e.title);
    const v = `${venueKey({ name: e.venue, town: e.town })}|${days[0]}`;
    if (stems.has(s) || venues.has(v)) return false;
    stems.add(s);
    venues.add(v);
    return true;
  });

  let chosen = kept;
  if (kept.length > LIST.maxEvents) {
    const pick: typeof kept = [];
    const series = () => pick.filter((e) => e.kind === "series").length;
    const onDay = (d: string) =>
      pick.filter((e) => scheduledDays(bySlug.get(e.slug)!, o.weekend)[0] === d)
        .length;
    const fits = (e: (typeof kept)[number]) =>
      !pick.includes(e) &&
      (e.kind !== "series" || series() < LIST.seriesCap) &&
      onDay(scheduledDays(bySlug.get(e.slug)!, o.weekend)[0]) < LIST.dayCap;
    for (const slot of TOWN_SLOTS) {
      const e = kept.find((x) => slot.test(x.town.trim()) && fits(x));
      if (e) pick.push(e);
    }
    for (const e of kept) {
      if (pick.length >= LIST.maxEvents) break;
      if (fits(e)) pick.push(e);
    }
    chosen = kept.filter((e) => pick.includes(e));
  }

  // A different doodle each where one fits, the best events choosing first.
  const used = new Set<string>();
  const events = chosen.map((e, i): ListEvent => {
    const row = bySlug.get(e.slug)!;
    const all = eventIcons(e.title, row.data.what);
    const icon = all.find((x) => !used.has(x)) ?? all[0];
    used.add(icon);
    const c = eventChips(row, o.weekend, o.parkNames);
    return {
      slug: e.slug,
      asListed: c.asListed,
      when: c.when,
      where: c.where,
      town: row.data.venue.town,
      days: scheduledDays(row, o.weekend),
      icon,
      kind: e.kind,
      rank: i + 1,
      firstAt: e.firstAt,
    };
  });
  return { events, pool, left };
}

/**
 * Measures in the reel's real fonts (scripts/reels/list.html, in
 * Chrome), or a test's stand-in. Heights are in px.
 */
export type ListMeasure = {
  /** Lines a name wraps to in the 648 px text column (Infinity: a word won't fit). */
  nameLines: (name: string) => number;
  /** Is each line of this meta within the text column? */
  metaFits: (meta: string) => boolean;
  /**
   * A footer's height with the room above it, wrapped in the panel's
   * width (Infinity past two lines).
   */
  footerHeight: (text: string) => number;
  /** An event's height with this many name and meta lines. */
  eventHeight: (nameLines: number, metaLines: number) => number;
  /** The day chip, with the room under it. */
  chip: number;
  /** Between events. */
  gap: number;
};

/** An event as it goes on a page: its name and meta chosen, its height. */
export type Placed = ListEvent & { name: string; meta: string; h: number };

/** The first name and meta that fit, and so the event's height. */
export function place(e: ListEvent, m: ListMeasure): Placed {
  const name = nameCuts(e.asListed).find((n) => m.nameLines(n) <= 2);
  if (!name) throw new Error(`no cut of "${e.asListed}" fits two lines`);
  const meta = metaOptions(e, e.days[0]).find((x) => m.metaFits(x));
  if (meta === undefined)
    throw new Error(`no time and place for "${e.asListed}" fits a line`);
  return {
    ...e,
    name,
    meta,
    h: m.eventHeight(m.nameLines(name), meta.split("\n").length),
  };
}

/** A page's content height: its chip, its events and their gaps, its footer. */
export const pageHeight = (
  hs: readonly number[],
  footer: number,
  m: Pick<ListMeasure, "chip" | "gap">,
) =>
  m.chip +
  hs.reduce((a, b) => a + b, 0) +
  m.gap * Math.max(0, hs.length - 1) +
  footer;

/**
 * One day's events split into pages, in order: the fewest pages that fit
 * (5 events and 1,112 px each), as even as can be (6 is 3 + 3), then the
 * shortest tallest page. Returns how many events go on each page.
 */
export function packDay(
  hs: readonly number[],
  /** The footer's height on these pages (0: none). */
  footer: number,
  m: Pick<ListMeasure, "chip" | "gap">,
): number[] {
  const n = hs.length;
  const fits = (a: number, b: number) =>
    b - a <= LIST.perPage &&
    pageHeight(hs.slice(a, b), footer, m) <= LIST.contentHeight;
  for (let pages = Math.ceil(n / LIST.perPage); pages <= n; pages++) {
    let best: { sizes: number[]; spread: number; tall: number } | null = null;
    const walk = (at: number, left: number, sizes: number[]) => {
      if (!left) {
        if (at !== n) return;
        const spread = Math.max(...sizes) - Math.min(...sizes);
        let a = 0;
        const tall = Math.max(
          ...sizes.map((k) => {
            const h = pageHeight(hs.slice(a, a + k), footer, m);
            a += k;
            return h;
          }),
        );
        if (
          !best ||
          spread < best.spread ||
          (spread === best.spread && tall < best.tall)
        )
          best = { sizes: [...sizes], spread, tall };
        return;
      }
      // Fuller pages first: 7 is 4 + 3.
      for (let b = n - (left - 1); b > at; b--)
        if (fits(at, b)) walk(b, left - 1, [...sizes, b - at]);
    };
    walk(0, pages, []);
    if (best) return (best as { sizes: number[] }).sizes;
  }
  throw new Error("an event is taller than a page");
}

/** A page's events in order: all-weekend and multi-day first, then by time, untimed last. */
export const dayOrder = (a: ListEvent, b: ListEvent) =>
  Number(b.days.length > 1) - Number(a.days.length > 1) ||
  Number(a.firstAt.length <= 10) - Number(b.firstAt.length <= 10) ||
  a.firstAt.localeCompare(b.firstAt) ||
  a.rank - b.rank;

/**
 * The events on pages: one or more per day, in day order, the footer on
 * a later day's page naming the all-weekend events. Returns the items (n
 * in page order) and the pages.
 */
export function layout(
  events: readonly ListEvent[],
  m: ListMeasure,
): { items: ReelItem[]; pages: ListPage[] } {
  const placed = events.map((e) => place(e, m));
  const days = [...new Set(placed.map((e) => e.days[0]))].sort();
  const allWk = placed
    .filter((e) => isAllWeekend(e.when))
    .sort((a, b) => dayOrder(a, b));
  const footer = allWk.length
    ? footerOptions(allWk.map((e) => e.name)).find(
        (f) => m.footerHeight(f) < Infinity,
      )
    : undefined;
  const items: ReelItem[] = [];
  const pages: ListPage[] = [];
  for (const [d, day] of days.entries()) {
    const evs = placed.filter((e) => e.days[0] === day).sort(dayOrder);
    const withFooter = d > 0 && !!footer;
    let at = 0;
    for (const k of packDay(
      evs.map((e) => e.h),
      withFooter ? m.footerHeight(footer) : 0,
      m,
    )) {
      const page: ListPage = { day, items: [] };
      for (const e of evs.slice(at, at + k)) {
        const n = items.length + 1;
        page.items.push(n);
        items.push({
          n,
          kind: "event",
          slug: e.slug,
          name: e.name,
          icon: e.icon,
          say: "",
          when: e.when,
          where: e.where,
          asListed: e.asListed,
          town: e.town,
          days: e.days,
          meta: e.meta,
          rank: e.rank,
        });
      }
      if (withFooter) page.footer = footer;
      pages.push(page);
      at += k;
    }
  }
  return { items, pages };
}

/**
 * The finished list spec, or null when fewer than 6 events are left. Over
 * 45 seconds, the lowest-ranked event goes and the pages are made again.
 * Every word comes from data (lib/reels/list-format.ts).
 */
export function draftList(o: {
  id: string;
  weekend: { from: string; to: string };
  events: readonly ListEvent[];
  measure: ListMeasure;
}): { spec: ReelSpecInput; seconds: number; dropped: string[] } | null {
  const week = weekOfWeekend(o.weekend.from);
  const events = [...o.events].sort((a, b) => a.rank - b.rank);
  const dropped: string[] = [];
  for (;;) {
    if (events.length < LIST.minEvents) return null;
    const { items, pages } = layout(events, o.measure);
    const seconds = listSeconds(pages.map((p) => p.items.length));
    if (seconds > LIST.capSeconds) {
      dropped.push(events.pop()!.slug);
      continue;
    }
    // Ranks are 1..n among the events kept.
    const order = [...items].sort((a, b) => a.rank! - b.rank!);
    order.forEach((it, i) => (it.rank = i + 1));
    return {
      spec: {
        id: o.id,
        kind: "list",
        theme: "crayon",
        week,
        topic: "this weekend with kids",
        source: "events",
        title: LIST_TITLE,
        sub: listDates(o.weekend),
        hook: listHook(items),
        end: LIST_END,
        items,
        pages,
        caption: listCaption({ week, items }),
        songMood: musicKeyword(week),
        songIdeas: [],
      },
      seconds,
      dropped,
    };
  }
}
