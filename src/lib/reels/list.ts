import { curate, priceOf } from "@/lib/events/curate";
import { type EventRow, titleStem, venueKey } from "@/lib/events/model";
import {
  eventChips,
  eventIcons,
  listEligible,
  type RankedEvent,
  scheduledDays,
  weekOfWeekend,
} from "./events";
import {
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
  nameOrder,
  placeOptions,
  teaserOptions,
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
  /** The stored venue's name (raw; the page may show its short name). */
  venue: string;
  /** The weekend days it's scheduled on (its page is the first). */
  days: string[];
  /** Doodles that fit it, best first (a page takes the first it hasn't used). */
  icons: string[];
  kind: EventRow["kind"];
  /** 1 is the best. */
  rank: number;
  /** Its first weekend day and start ("2026-12-0510:30"), for ordering. */
  firstAt: string;
};

/**
 * A store's own promotion: its venue or title is a retail store's (still
 * listed, after the rest).
 */
const STORES =
  /\b(anthropologie|target|walmart|barnes (&|and) noble|nordstrom|lululemon|rei|costco|fred meyer|macy'?s|kohl'?s|michaels|joann|hobby lobby|build-a-bear|gap|old navy|pottery barn|williams[- ]sonoma|apple store|lego store)\b/i;

/** Before 3 pm on a Friday: a school-day class most families can't make. */
const fridayDaytime = (e: { firstAt: string; days: string[] }, fri: string) =>
  e.days.length === 1 &&
  e.days[0] === fri &&
  e.firstAt.length > 10 &&
  e.firstAt.slice(10) < "15:00";

/**
 * Doodles for the list, best first: music, gifts and blocks words first
 * (the kit has no music or gift drawing: sound_on, heart and star are the
 * closest; blocks is its own), then the weekend reel's choices
 * (events.ts eventIcons), and never its calendar fallback: plain,
 * cheerful doodles instead.
 */
const LIST_WORDS: [RegExp, string][] = [
  [/\bcarol|\bsing|choir|\bnoise\b|concert|\bmusic/, "sound_on"],
  [/\bmarket|\bshop\b|\bshopping\b|bazaar|\bfair\b/, "heart"],
  [/ornament/, "star"],
  [/\blego|\bblocks?\b|\bbuild/, "blocks"],
];
const PLAIN = ["sparkles", "star", "heart", "sun", "party", "crayon"];

/** The weekend reel's last resorts (events.ts FALLBACK_WORDS) and its calendar. */
const LAST_RESORTS = new Set(["crayon", "party", "calendar"]);

export function listIcons(title: string, what: string): string[] {
  const out: string[] = [];
  const add = (icon: string) => {
    if (icon !== "calendar" && !out.includes(icon)) out.push(icon);
  };
  const words = (text: string) => {
    for (const [re, icon] of LIST_WORDS)
      if (re.test(text.toLowerCase())) add(icon);
  };
  // The title's words first (ours, then the weekend reel's specific
  // ones), then our line's, then the rest.
  words(title);
  eventIcons(title, "")
    .filter((x) => !LAST_RESORTS.has(x))
    .forEach(add);
  words(what);
  [...eventIcons(title, what), ...PLAIN].forEach(add);
  return out;
}

/**
 * The list's events, best first: the weekend's eligible events
 * (lib/reels/events.ts listEligible: the newsletter's pool, ranked like
 * the weekend reel, less events for 13 and up and titles that say
 * canceled, full or grown-ups only), then a store's promotion or a Friday
 * class before 3 pm after the rest; one per program (a title stem) and
 * one per venue on each page's day. Then lib/events/curate.ts picks up to
 * 15: Bend's good events first, other towns only while under 8, English
 * first, at most 2 library events and 2 at one venue.
 */
export function listPicks(
  rows: readonly EventRow[],
  o: {
    now: Date;
    weekend: { from: string; to: string };
    parkNames?: ReadonlyMap<string, string>;
  },
): { events: ListEvent[]; pool: number; left: string[] } {
  const { order, pool, left } = listEligible(rows, o);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const dayOf = (slug: string) =>
    scheduledDays(bySlug.get(slug)!, o.weekend)[0];
  const later = (e: (typeof order)[number]) =>
    Number(STORES.test(`${e.venue} ${e.title}`)) +
    Number(
      fridayDaytime(
        {
          firstAt: e.firstAt,
          days: scheduledDays(bySlug.get(e.slug)!, o.weekend),
        },
        o.weekend.from,
      ),
    );
  // A stable sort: the weekend reel's order within each.
  const ranked = order
    .map((e, i) => ({ e, i, k: later(e) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.e);
  const stems = new Set<string>();
  const venues = new Set<string>();
  const kept = ranked.filter((e) => {
    const s = titleStem(e.title);
    const v = `${venueKey({ name: e.venue, town: e.town })}|${dayOf(e.slug)}`;
    if (stems.has(s) || venues.has(v)) return false;
    stems.add(s);
    venues.add(v);
    return true;
  });

  // Bend first, English first, the real thing over the regular, at most
  // 2 library events (lib/events/curate.ts); the rank stays the order's.
  const cur = curate(
    kept,
    (e) => ({
      title: e.title,
      venue: e.venue,
      town: e.town,
      organizer: bySlug.get(e.slug)!.data.organizer?.name,
      kind: e.kind,
      day: dayOf(e.slug),
      at: e.firstAt,
      demoted: later(e) > 0,
      price: priceOf(bySlug.get(e.slug)!.data.cost),
      about: `${bySlug.get(e.slug)!.data.what} ${bySlug.get(e.slug)!.data.ages_text ?? ""}`,
    }),
    { max: LIST.maxEvents, target: LIST.target, min: LIST.minEvents },
  );
  for (const { item, why } of cur.left) left.push(`${item.slug}: ${why}`);
  const chosen = kept.filter((e) => cur.picks.includes(e));
  return { events: listEvents(rows, chosen, o), pool, left };
}

/** The chosen events, in rank order, as the list's items with their raw values. */
export function listEvents(
  rows: readonly EventRow[],
  chosen: readonly RankedEvent[],
  o: {
    weekend: { from: string; to: string };
    parkNames?: ReadonlyMap<string, string>;
  },
): ListEvent[] {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return chosen.map((e, i): ListEvent => {
    const row = bySlug.get(e.slug)!;
    const c = eventChips(row, o.weekend, o.parkNames);
    return {
      slug: e.slug,
      asListed: c.asListed,
      when: c.when,
      where: c.where,
      town: row.data.venue.town,
      venue: row.data.venue.name,
      days: scheduledDays(row, o.weekend),
      icons: listIcons(e.title, row.data.what),
      kind: e.kind,
      rank: i + 1,
      firstAt: e.firstAt,
    };
  });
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
  /** Does the hook's teaser fit its three lines? */
  teaserFits: (text: string) => boolean;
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
  const name = nameOrder(e.asListed, [
    e.where,
    e.venue,
    ...placeOptions(e),
  ]).find((n) => m.nameLines(n) <= 2);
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

/** A page's content height: its chip, its events and their gaps. */
export const pageHeight = (
  hs: readonly number[],
  m: Pick<ListMeasure, "chip" | "gap">,
) =>
  m.chip + hs.reduce((a, b) => a + b, 0) + m.gap * Math.max(0, hs.length - 1);

/**
 * One day's events split into pages, in order: the fewest pages that fit
 * (5 events and 1,132 px each), as even as can be (6 is 3 + 3), then the
 * shortest tallest page. Returns how many events go on each page.
 */
export function packDay(
  hs: readonly number[],
  m: Pick<ListMeasure, "chip" | "gap">,
): number[] {
  const n = hs.length;
  const fits = (a: number, b: number) =>
    b - a <= LIST.perPage &&
    pageHeight(hs.slice(a, b), m) <= LIST.contentHeight;
  for (let pages = Math.ceil(n / LIST.perPage); pages <= n; pages++) {
    let best: { sizes: number[]; spread: number; tall: number } | null = null;
    const walk = (at: number, left: number, sizes: number[]) => {
      if (!left) {
        if (at !== n) return;
        const spread = Math.max(...sizes) - Math.min(...sizes);
        let a = 0;
        const tall = Math.max(
          ...sizes.map((k) => {
            const h = pageHeight(hs.slice(a, a + k), m);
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
 * The events on pages: one or more per day, in day order, each page's
 * doodles all different (an event takes its best one the page hasn't
 * used). Returns the items (n in page order) and the pages.
 */
export function layout(
  events: readonly ListEvent[],
  m: ListMeasure,
): { items: ReelItem[]; pages: ListPage[] } {
  const placed = events.map((e) => place(e, m));
  const days = [...new Set(placed.map((e) => e.days[0]))].sort();
  const items: ReelItem[] = [];
  const pages: ListPage[] = [];
  for (const day of days) {
    const evs = placed.filter((e) => e.days[0] === day).sort(dayOrder);
    let at = 0;
    for (const k of packDay(
      evs.map((e) => e.h),
      m,
    )) {
      const page: ListPage = { day, items: [] };
      const used = new Set<string>();
      // The best-ranked events on the page choose their doodles first.
      const mine = evs.slice(at, at + k);
      const icon = new Map<string, string>();
      for (const e of [...mine].sort((a, b) => a.rank - b.rank)) {
        const pick = e.icons.find((x) => !used.has(x)) ?? e.icons[0];
        used.add(pick);
        icon.set(e.slug, pick);
      }
      for (const e of mine) {
        const n = items.length + 1;
        page.items.push(n);
        items.push({
          n,
          kind: "event",
          slug: e.slug,
          name: e.name,
          icon: icon.get(e.slug)!,
          say: "",
          when: e.when,
          where: e.where,
          asListed: e.asListed,
          town: e.town,
          venue: e.venue,
          eventKind: e.kind,
          days: e.days,
          meta: e.meta,
          rank: e.rank,
        });
      }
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
}): {
  spec: ReelSpecInput;
  seconds: number;
  dropped: { slug: string; why: string }[];
} | null {
  const week = weekOfWeekend(o.weekend.from);
  const dropped: { slug: string; why: string }[] = [];
  // An event no cut of whose name (or time and place) fits is left out,
  // not the whole week.
  const events = [...o.events]
    .sort((a, b) => a.rank - b.rank)
    .filter((e) => {
      try {
        place(e, o.measure);
        return true;
      } catch (err) {
        dropped.push({ slug: e.slug, why: (err as Error).message });
        return false;
      }
    });
  for (;;) {
    if (events.length < LIST.minEvents) return null;
    const { items, pages } = layout(events, o.measure);
    const seconds = listSeconds(pages.map((p) => p.items.length));
    if (seconds > LIST.capSeconds) {
      dropped.push({
        slug: events.pop()!.slug,
        why: `past ${LIST.capSeconds} seconds`,
      });
      continue;
    }
    // Ranks are 1..n among the events kept.
    const order = [...items].sort((a, b) => a.rank! - b.rank!);
    order.forEach((it, i) => (it.rank = i + 1));
    const teasers = teaserOptions(items);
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
        teaser: teasers.find((t) => o.measure.teaserFits(t)) ?? teasers.at(-1),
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
