import {
  clock,
  costChip,
  monthDay,
  type EventDate,
  type EventRow,
  titleStem,
  venueKey,
  whenLine,
} from "@/lib/events/model";
import { type PlanEvent, planEvents } from "@/lib/events/plan-events";
import { addDays, pacific, weekdayOf } from "@/lib/news/time";
import { LIMITS } from "./spec";

export { nameFromTitle } from "./spec";

/**
 * The weekend reel's picks (pnpm reel:draft --source events): 3 or 4 of
 * this coming weekend's kids' events, Bend first. Built on the Thursday
 * newsletter's own pool (lib/events/plan-events.ts planEvents: listed,
 * confirmed, kids', scheduled that day, not verified only on a
 * newsletter's listing), so every event in the reel is one the email can
 * list too ("Full list in Thursday's email").
 *
 * Every chip comes from data and is never typed: `when` from the stored
 * dates, `where` from the stored venue (or its park on our map, or its
 * town, when the venue's name is too long for the chip). The name is the
 * stored title, shortened only by cutting it (a writer may cut it further,
 * keeping only its words: spec.ts checks against `asListed`). Pure.
 */

/** A weekend event, ready for a card. */
export type WeekendEvent = {
  slug: string;
  /** The card's name: the title, cut to fit when it can be. */
  name: string;
  /** The title exactly as stored: the name may only use its words. */
  asListed: string;
  /** "SAT 10 AM", "SAT + SUN", "FRI to SUN" */
  when: string;
  /** "Central Library", "Sisters" */
  where: string;
  /** What the writer works from (never on screen). */
  facts: string[];
  icon: string;
  town: string;
};

/**
 * The weekend a reel drafted now is for: the Friday on or after today
 * (Pacific) through Sunday. On a Saturday or Sunday, next weekend: a reel
 * goes up Thursday or Friday, before its weekend.
 */
export function comingWeekend(now: Date): { from: string; to: string } {
  const today = pacific(now).date;
  const wd = weekdayOf(today);
  const fri = addDays(today, wd === 6 ? 6 : (5 - wd + 7) % 7);
  return { from: fri, to: addDays(fri, 2) };
}

/** The Monday of a weekend's week (the spec's week). */
export const weekOfWeekend = (fri: string) => addDays(fri, -4);

/** The weekend's dates for the hook card's sub: "Dec 4 to 6", "Jan 30 to Feb 1". */
export function weekendLabel(w: { from: string; to: string }): string {
  const [a, b] = [monthDay(w.from), monthDay(w.to)];
  return a.slice(0, 3) === b.slice(0, 3)
    ? `${a} to ${b.slice(4)}`
    : `${a} to ${b}`;
}

const DAY3 = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The weekend days (inside from..to) one stored date covers. */
function daysIn(d: EventDate, w: { from: string; to: string }): string[] {
  const out: string[] = [];
  const last = d.end_day && d.end_day > d.day ? d.end_day : d.day;
  for (let day = d.day; day <= last; day = addDays(day, 1))
    if (day >= w.from && day <= w.to) out.push(day);
  return out;
}

/** The big chip: at most this many characters (it's 84 px Shantell Sans). */
export const WHEN_CHARS = 16;

/**
 * The card's time, from the stored dates only: "SAT 10 AM", "SAT 10 AM +
 * 2 PM", "SAT + SUN 11 AM" (same start both days), "FRI to SUN" (three
 * days, or times that differ), "SAT" (no time printed). Never longer than
 * WHEN_CHARS: past that, the times go and the days stay.
 */
export function whenChip(
  dates: readonly EventDate[],
  w: { from: string; to: string },
): string {
  const occ = dates.flatMap((d) =>
    daysIn(d, w).map((day) => ({ day, start: d.start })),
  );
  if (!occ.length) return "";
  const days = [...new Set(occ.map((o) => o.day))].sort();
  const label =
    days.length === 1
      ? DAY3[weekdayOf(days[0])]
      : days.length === 2
        ? `${DAY3[weekdayOf(days[0])]} + ${DAY3[weekdayOf(days[1])]}`
        : `${DAY3[weekdayOf(days[0])]} to ${DAY3[weekdayOf(days.at(-1)!)]}`;
  const starts = [...new Set(occ.map((o) => o.start ?? ""))];
  const t = (s: string) => clock(s).toUpperCase();
  let full = label;
  if (!starts.includes("")) {
    if (starts.length === 1) full = `${label} ${t(starts[0])}`;
    else if (days.length === 1 && starts.length === 2)
      full = `${label} ${starts.sort().map(t).join(" + ")}`;
  }
  return full.length <= WHEN_CHARS ? full : label;
}

/**
 * The card's place, from the stored venue: its name when it fits, the
 * part before a " - " or "," when that fits, its park on our map, else
 * its town. Outside Bend the town rides along when it fits ("Sisters
 * Library" already says it).
 */
export function whereChip(
  venue: { name: string; town: string },
  parkName: string | null,
): string {
  const max = LIMITS.chipChars;
  const name = venue.name.trim();
  const head = name.split(/ - | – |, /)[0].trim();
  const bend = venue.town.trim().toLowerCase() === "bend";
  const withTown = (v: string) =>
    bend || v.toLowerCase().includes(venue.town.toLowerCase())
      ? v
      : `${v}, ${venue.town}`;
  for (const v of [name, head, parkName ?? ""].filter((s) => s.length >= 4)) {
    if (withTown(v).length <= max) return withTown(v);
    if (bend && v.length <= max) return v;
  }
  return venue.town;
}

/**
 * The title, cut to fit a card's name when a clean cut does it: before a
 * ":" or "(" or " - ", or before " at <venue>". Else the whole title,
 * for the writer to cut (with only its words).
 */
export function cardName(title: string): string {
  const t = title.trim();
  if (t.length <= LIMITS.nameChars) return t;
  for (const cut of [/\s*[:(|]/, / - | – /, / at /i]) {
    const head = t.split(cut)[0].trim();
    if (head.length >= 4 && head.length <= LIMITS.nameChars) return head;
  }
  return t;
}

const ICON_WORDS: [RegExp, string][] = [
  [/\bstor(y|ies)\b|\bbooks?\b|\bread|librar/, "book"],
  [/santa|\bclaus\b|\belf\b|\belves\b/, "teddy"],
  [/tree lighting|christmas tree|tree farm/, "tree"],
  [/\blight|illuminat|lantern|menorah|candle|\bglow/, "sparkles"],
  [
    /gingerbread|cookie|\bbak(e|ing)\b|cupcake|breakfast|tea party|pancake/,
    "cupcake",
  ],
  [/parade|festival|celebrat|\bpart(y|ies)\b|carnival|market/, "party"],
  [/cocoa|cider|coffee/, "cup"],
  [/\btrains?\b|railroad/, "train"],
  [/\bswim|\bpool\b|splash/, "swim_ring"],
  [/\bstar(s|gazing)?\b|planetarium|telescope|astronom/, "star"],
  [
    /\barts?\b|craft|paint|\bdraw|\bclay\b|ornament|sticker|\bmake\b|lego|\bbuild/,
    "crayon",
  ],
  [
    /movie|\bfilm|theat|\bshows?\b|musical|concert|\bcarol|\bmusic|\bsing/,
    "ticket",
  ],
  [/\bhike|\btrail|\bwalk\b|\brun\b|\b5k\b|miler/, "trail"],
  [/\bsnow|\bsled|\bski(ing)?\b/, "mountains"],
  [/\bpark\b|playground/, "playground"],
];

/**
 * Doodles that fit an event, best first, from its title and then our own
 * line about it ("calendar" when nothing does).
 */
export function eventIcons(title: string, what: string): string[] {
  const out: string[] = [];
  for (const text of [title.toLowerCase(), what.toLowerCase()])
    for (const [re, icon] of ICON_WORDS)
      if (re.test(text) && !out.includes(icon)) out.push(icon);
  return [...out, "calendar"];
}

type Cand = PlanEvent & {
  kind: EventRow["kind"];
  /** Its first weekend day and start, for ordering. */
  firstAt: string;
  days: string[];
};

const isBend = (town: string) => town.trim().toLowerCase() === "bend";

/**
 * This weekend's picks, in the order they happen (Friday first). The
 * pool is the newsletter's (planEvents, from today), with a date this
 * weekend. Bend comes first, then one-offs and annual events before a
 * weekly regular, then a printed start time, then the soonest. No two at
 * one venue and no two of one program (a title stem), and at most two on
 * one day while other days have something.
 */
export function weekendPicks(
  rows: readonly EventRow[],
  o: {
    now: Date;
    weekend: { from: string; to: string };
    count: number;
    /** Park names on our map by slug (where an event's venue is a park). */
    parkNames?: ReadonlyMap<string, string>;
  },
): { picks: WeekendEvent[]; pool: number } {
  const today = pacific(o.now).date;
  const kinds = new Map(rows.map((r) => [r.slug, r.kind]));
  const stored = new Map(rows.map((r) => [r.slug, r.data]));
  const from = today > o.weekend.from ? today : o.weekend.from;
  const w = { from, to: o.weekend.to };
  const pool: Cand[] = planEvents(rows, today, w, o.now)
    .filter((e) => e.weekend)
    .map((e) => {
      const inWk = e.dates
        .flatMap((d) => daysIn(d, w).map((day) => `${day}${d.start ?? ""}`))
        .sort();
      return {
        ...e,
        kind: kinds.get(e.slug) ?? "series",
        firstAt: inWk[0] ?? "",
        days: [...new Set(inWk.map((s) => s.slice(0, 10)))],
      };
    })
    .filter((e) => e.firstAt);
  const order = [...pool].sort(
    (a, b) =>
      Number(!isBend(a.town)) - Number(!isBend(b.town)) ||
      Number(a.kind === "series") - Number(b.kind === "series") ||
      Number(a.firstAt.length <= 10) - Number(b.firstAt.length <= 10) ||
      a.firstAt.localeCompare(b.firstAt) ||
      a.slug.localeCompare(b.slug),
  );

  const chosen: Cand[] = [];
  const venues = new Set<string>();
  const stems = new Set<string>();
  const perDay = new Map<string, number>();
  const take = (capDays: boolean) => {
    for (const e of order) {
      if (chosen.length >= o.count) return;
      if (chosen.includes(e)) continue;
      const v = venueKey({ name: e.venue, town: e.town });
      const s = titleStem(e.title);
      if (venues.has(v) || stems.has(s)) continue;
      const day = e.firstAt.slice(0, 10);
      if (capDays && (perDay.get(day) ?? 0) >= 2) continue;
      chosen.push(e);
      venues.add(v);
      stems.add(s);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
  };
  take(true);
  take(false);

  chosen.sort((a, b) => a.firstAt.localeCompare(b.firstAt));
  // One doodle each, so the hook card's row of doodles never repeats.
  const used = new Set<string>();
  const icons = chosen.map((e) => {
    const all = eventIcons(e.title, stored.get(e.slug)!.what);
    const icon = all.find((x) => !used.has(x)) ?? all[0];
    used.add(icon);
    return icon;
  });
  const picks = chosen.map((e, i): WeekendEvent => {
    const data = stored.get(e.slug)!;
    const weekendDates = e.dates.filter((d) => daysIn(d, w).length);
    const facts = [
      data.what,
      ...(data.short ? [`Kids: ${data.short}`] : []),
      ...weekendDates.map((d) => `When: ${whenLine(d)}`),
      `Where: ${e.venue}, ${e.town}`,
      ...(e.ages_text ? [`Ages: ${e.ages_text}`] : []),
      ...(costChip(data) ? [`Cost (never on screen): ${costChip(data)}`] : []),
      ...(e.setting ? [`Setting: ${e.setting}`] : []),
      ...(data.signup?.kind === "required" || data.signup?.kind === "sellout"
        ? [`Sign-up: ${data.signup.kind}`]
        : []),
    ];
    return {
      slug: e.slug,
      name: cardName(e.title),
      asListed: e.title,
      when: whenChip(weekendDates, w),
      where: whereChip(
        { name: e.venue, town: e.town },
        e.park ? (o.parkNames?.get(e.park) ?? null) : null,
      ),
      facts,
      icon: icons[i],
      town: e.town,
    };
  });
  return { picks, pool: pool.length };
}
