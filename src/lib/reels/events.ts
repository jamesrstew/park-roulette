import {
  clock,
  costChip,
  statusOn,
  type EventDate,
  type EventRow,
  titleStem,
  venueKey,
  whenLine,
} from "@/lib/events/model";
import { grade, priceOf } from "@/lib/events/curate";
import { type PlanEvent, planEvents } from "@/lib/events/plan-events";
import { addDays, pacific, weekdayOf } from "@/lib/news/time";
import { LIST, LIST_MEANING, listDates } from "./list-format";
import { LIMITS, LINKY, type ReelSpec, weekendLabel } from "./spec";

export { nameFromTitle, weekendLabel } from "./spec";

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

const DAY_NAMES: Record<string, string> = {
  FRI: "Friday",
  SAT: "Saturday",
  SUN: "Sunday",
};

/**
 * The end card's send, naming the day from the events: "Send this to
 * your\nSaturday crew." when every event is on one day, "weekend crew"
 * when they span days.
 */
export function sendLine(picks: readonly Pick<WeekendEvent, "when">[]): string {
  const days = new Set<string>();
  for (const p of picks) {
    if (/ALL WEEKEND| to /.test(p.when))
      ["FRI", "SAT", "SUN"].forEach((d) => days.add(d));
    for (const d of p.when.match(/\b(FRI|SAT|SUN)\b/g) ?? []) days.add(d);
  }
  const one = days.size === 1 ? DAY_NAMES[[...days][0]] : null;
  return `Send this to your\n${one ?? "weekend"} crew.`;
}

/** "11AM", "4PM", "10:30AM": a time of day for opening hours. */
function shortClock(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "AM" : "PM"}`;
}

/**
 * The card's time, from the stored dates only: "SAT 10 AM", "SAT 10 AM +
 * 2 PM", "SAT + SUN 11 AM" (same start both days), "ALL WEEKEND" (Friday
 * to Sunday: a drop-in; "ALL WEEKEND · 11AM–4PM" when its hours are the same
 * every day, under 12 hours), "SAT" (no time printed), with a shared start
 * time when there is one. Never longer than WHEN_CHARS: past that, the
 * times go and the days stay.
 */
export function whenChip(
  dates: readonly EventDate[],
  w: { from: string; to: string },
): string {
  const occ = dates.flatMap((d) =>
    daysIn(d, w).map((day) => ({ day, start: d.start, end: d.end })),
  );
  if (!occ.length) return "";
  const days = [...new Set(occ.map((o) => o.day))].sort();
  const label =
    days.length === 1
      ? DAY3[weekdayOf(days[0])]
      : days.length === 2
        ? `${DAY3[weekdayOf(days[0])]} + ${DAY3[weekdayOf(days[1])]}`
        : days.length === 3
          ? "ALL WEEKEND"
          : `${DAY3[weekdayOf(days[0])]} to ${DAY3[weekdayOf(days.at(-1)!)]}`;
  const starts = [...new Set(occ.map((o) => o.start ?? ""))];
  const t = (s: string) => clock(s).toUpperCase();
  // A drop-in with the same hours every day: "ALL WEEKEND · 11AM–4PM"
  // (a day of 12 hours or more isn't "hours", and a chip that won't fit
  // goes without them).
  const ends = [...new Set(occ.map((o) => o.end ?? ""))];
  const mins = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  if (
    days.length === 3 &&
    starts.length === 1 &&
    ends.length === 1 &&
    starts[0] &&
    ends[0] &&
    mins(ends[0]) > mins(starts[0]) &&
    mins(ends[0]) - mins(starts[0]) < 12 * 60
  ) {
    const hours = `${label} · ${shortClock(starts[0])}–${shortClock(ends[0])}`;
    if (hours.length <= LIMITS.chipChars) return hours;
  }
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
  // Before "story" and "santa": a letter to Santa is mail.
  [
    /letters? to santa|\bmail(box(es)?)?\b|\bletters?\b|post office|wish lists?/,
    "mail",
  ],
  [/\bstor(y|ies)\b|\bbooks?\b|\bread|librar/, "book"],
  [/tree lighting|christmas tree|tree farm/, "tree"],
  [/santa|\bclaus\b|\belf\b|\belves\b|\bpuppets?\b|\btoys?\b/, "teddy"],
  [
    /petting|\bzoo\b|\bfarm\b|\bgoats?\b|\bponies\b|\bpony\b|\banimals?\b|\bducks?\b/,
    "goose",
  ],
  [/\bdogs?\b|\bpupp(y|ies)\b/, "dog_friendly"],
  [/\bscience\b|\bstem\b|\brobot|\bcod(e|ing)\b|engineer|\btinker/, "wrench"],
  [/\bcook(ing)?\b|\bkitchen\b|\bfood\b|\bpizza\b|\btacos?\b/, "food_truck"],
  [/\blight|illuminat|lantern|menorah|candle|\bglow/, "sparkles"],
  [
    /gingerbread|cookie|\bbak(e|ing)\b|cupcake|breakfast|tea party|pancake/,
    "cupcake",
  ],
  [/cocoa|cider|coffee/, "cup"],
  [/\btrains?\b|railroad/, "train"],
  [/\bswim|\bpool\b|splash/, "swim_ring"],
  [/\bstar(s|gazing)?\b|planetarium|telescope|astronom|stickers?/, "star"],
  [/\bdraw|cartoon|paint|sketch|illustrat|\bcomics?\b/, "pencil"],
  [
    /movie|\bfilm|theat|\bshows?\b|musical|concert|\bcarol|\bmusic|\bsing/,
    "ticket",
  ],
  [/\bhike|\btrail|\bwalk\b|\brun\b|\b5k\b|miler/, "trail"],
  [/\bsnow|\bsled|\bski(ing)?\b/, "mountains"],
  [/\bpark\b|playground/, "playground"],
];

/**
 * Last resorts: the crayon is the brand's own motif and the party popper
 * fits almost anything, so either is used only when nothing specific does.
 */
const FALLBACK_WORDS: [RegExp, string][] = [
  [/\barts?\b|craft|\bclay\b|ornament|\bmake\b|lego|\bbuild/, "crayon"],
  [/parade|festival|celebrat|\bpart(y|ies)\b|carnival|market/, "party"],
];

/**
 * Doodles that fit an event, best first, from its title and then our own
 * line about it ("calendar" when nothing does).
 */
export function eventIcons(title: string, what: string): string[] {
  const out: string[] = [];
  // Specific doodles first (the title's, then our line's), the last
  // resorts after them.
  for (const words of [ICON_WORDS, FALLBACK_WORDS])
    for (const text of [title.toLowerCase(), what.toLowerCase()])
      for (const [re, icon] of words)
        if (re.test(text) && !out.includes(icon)) out.push(icon);
  return [...out, "calendar"];
}

export type RankedEvent = PlanEvent & {
  kind: EventRow["kind"];
  /** Its first weekend day and start, for ordering. */
  firstAt: string;
  days: string[];
};
type Cand = RankedEvent;

/**
 * The weekend's events, best first, as the weekend and list reels rank
 * them. The pool is the newsletter's (planEvents, from today), with a
 * date this weekend. English first, then curate()'s order (lib/events/
 * curate.ts): Bend's good events (holidays, shows and one-offs over
 * weekly regulars and library programs), good ones next door and
 * farther, then Bend's regulars, the rest after; best grade first, then one-offs and
 * annual events before a series, then one with a real place (not just
 * its town), then a printed start time, then the soonest. An event whose
 * name, time, place or listed title looks like a link, an address or a
 * handle can't go in a reel (render and publish refuse it, and nobody
 * may retype it): it's left out, and `left` says why.
 */
export function rankedWeekend(
  rows: readonly EventRow[],
  o: {
    now: Date;
    weekend: { from: string; to: string };
    parkNames?: ReadonlyMap<string, string>;
  },
): { order: RankedEvent[]; pool: number; left: string[] } {
  const today = pacific(o.now).date;
  const kinds = new Map(rows.map((r) => [r.slug, r.kind]));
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
  // A place chip that's only the town says nothing: such events come later.
  const townOnly = (e: Cand) =>
    whereChip(
      { name: e.venue, town: e.town },
      e.park ? (o.parkNames?.get(e.park) ?? null) : null,
    ) === e.town;
  const rowOf = new Map(rows.map((r) => [r.slug, r]));
  const graded = new Map(
    pool.map((e) => [
      e.slug,
      grade({
        title: e.title,
        venue: e.venue,
        town: e.town,
        organizer: rowOf.get(e.slug)?.data.organizer?.name,
        price: priceOf(rowOf.get(e.slug)?.data.cost),
        about: `${rowOf.get(e.slug)?.data.what ?? ""} ${e.ages_text ?? ""}`,
        kind: e.kind,
        day: e.firstAt.slice(0, 10),
        at: e.firstAt,
      }),
    ]),
  );
  const g = (e: Cand) => graded.get(e.slug)!;
  // curate()'s fill order: Bend's good events, then good ones next door
  // and farther, then Bend's regulars, then the rest.
  const tier = (e: Cand) => {
    const x = g(e);
    const ring = x.area === "bend" ? 0 : x.area === "nearby" ? 1 : 2;
    return x.good ? ring : 3 + ring;
  };
  const order = [...pool].sort(
    (a, b) =>
      Number(!g(a).english) - Number(!g(b).english) ||
      tier(a) - tier(b) ||
      g(b).score - g(a).score ||
      Number(a.kind === "series") - Number(b.kind === "series") ||
      Number(townOnly(a)) - Number(townOnly(b)) ||
      Number(a.firstAt.length <= 10) - Number(b.firstAt.length <= 10) ||
      a.firstAt.localeCompare(b.firstAt) ||
      a.slug.localeCompare(b.slug),
  );

  const byslug = new Map(rows.map((r) => [r.slug, r]));
  const left: string[] = [];
  const linky = (e: Cand) => {
    const c = eventChips(byslug.get(e.slug)!, o.weekend, o.parkNames);
    const bad = [cardName(e.title), c.when, c.where, c.asListed].find((v) =>
      LINKY.test(v),
    );
    if (bad) left.push(`${e.slug}: "${bad}" looks like a link or an address`);
    return !!bad;
  };
  return {
    order: order.filter((e) => !linky(e)),
    pool: pool.length,
    left,
  };
}

/**
 * The weekend's events that may go on a list reel, best first:
 * rankedWeekend's (the newsletter's pool: listed, kids', confirmed, not
 * verified only on a listing, scheduled this weekend, nothing link-like),
 * less events whose youngest printed age is 13 or more and titles in
 * LIST_MEANING. `left` says why each one that's out is out. The drafter
 * picks from these, and publish checks every item is still one.
 */
export function listEligible(
  rows: readonly EventRow[],
  o: {
    now: Date;
    weekend: { from: string; to: string };
    parkNames?: ReadonlyMap<string, string>;
  },
): { order: RankedEvent[]; pool: number; left: string[] } {
  const { order, pool, left } = rankedWeekend(rows, o);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return {
    order: order.filter((e) => {
      const row = bySlug.get(e.slug)!;
      if ((row.data.ages?.range?.[0] ?? 0) >= LIST.teenAge) {
        left.push(`${e.slug}: for ages ${row.data.ages_text ?? "13 and up"}`);
        return false;
      }
      if (LIST_MEANING.test(row.data.title)) {
        left.push(
          `${e.slug}: "${row.data.title}" (canceled, full or not for little kids)`,
        );
        return false;
      }
      return true;
    }),
    pool,
    left,
  };
}

/**
 * This weekend's picks, in the order they happen (Friday first), from
 * rankedWeekend's order. No two at one venue and no two of one program
 * (a title stem), and at most two on one day while other days have
 * something.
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
): { picks: WeekendEvent[]; pool: number; left: string[] } {
  const today = pacific(o.now).date;
  const stored = new Map(rows.map((r) => [r.slug, r.data]));
  const from = today > o.weekend.from ? today : o.weekend.from;
  const w = { from, to: o.weekend.to };
  const byslug = new Map(rows.map((r) => [r.slug, r]));
  const { order, pool, left } = rankedWeekend(rows, o);
  const usable = new Set(order);

  const chosen: Cand[] = [];
  const venues = new Set<string>();
  const stems = new Set<string>();
  const perDay = new Map<string, number>();
  const take = (capDays: boolean) => {
    for (const e of order) {
      if (chosen.length >= o.count) return;
      if (chosen.includes(e) || !usable.has(e)) continue;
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
    const chips = eventChips(byslug.get(e.slug)!, o.weekend, o.parkNames);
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
      ...chips,
      facts,
      icon: icons[i],
      town: e.town,
    };
  });
  return { picks, pool, left };
}

/**
 * An event's chips and title, from its stored row alone: the whole
 * weekend's scheduled dates (never clipped to today, so a reel drafted
 * Thursday and fixed Friday derives the same chips).
 */
export function eventChips(
  row: EventRow,
  weekend: { from: string; to: string },
  parkNames?: ReadonlyMap<string, string>,
): { when: string; where: string; asListed: string } {
  const dates = row.data.dates.filter(
    (d) =>
      daysIn(d, weekend).length &&
      statusOn(row.data, d.day, row.status) === "scheduled",
  );
  const v = row.data.venue;
  return {
    when: whenChip(dates, weekend),
    where: whereChip(v, v.park ? (parkNames?.get(v.park) ?? null) : null),
    asListed: row.data.title,
  };
}

/**
 * The weekend days (inside the weekend) a stored event is scheduled on:
 * a list item's raw `days`, over the whole weekend like eventChips.
 */
export function scheduledDays(
  row: EventRow,
  weekend: { from: string; to: string },
): string[] {
  return [
    ...new Set(
      row.data.dates
        .filter((d) => statusOn(row.data, d.day, row.status) === "scheduled")
        .flatMap((d) => daysIn(d, weekend)),
    ),
  ].sort();
}

/** The weekend a weekend reel's week is for (its Friday to Sunday). */
export const weekendOfWeek = (week: string) => ({
  from: addDays(week, 4),
  to: addDays(week, 6),
});

/**
 * Why a weekend spec doesn't match the stored events (publish refuses
 * it): each event must still be stored, confirmed and scheduled on a day
 * of its weekend, and its when, where and title exactly what the data
 * makes; the sub is the weekend's dates.
 */
export function weekendDataProblems(
  spec: Pick<ReelSpec, "kind" | "week" | "sub" | "items">,
  rows: readonly EventRow[],
  o: { now: Date; parkNames?: ReadonlyMap<string, string> },
): string[] {
  if (spec.kind === "list") return listDataProblems(spec, rows, o);
  if (spec.kind !== "weekend") return [];
  if (!spec.week) return ["a weekend reel needs its week"];
  const wk = weekendOfWeek(spec.week);
  const out: string[] = [];
  if (spec.sub !== weekendLabel(wk))
    out.push(`sub must be "${weekendLabel(wk)}" (the weekend's dates)`);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  for (const it of spec.items) {
    const at = `#${it.n} ${it.name}`;
    const row = it.slug ? bySlug.get(it.slug) : undefined;
    if (!row) {
      out.push(`${at}: no stored event "${it.slug ?? ""}"`);
      continue;
    }
    // Checked over the whole weekend (a fix on Saturday keeps Friday's
    // event): it must still have a scheduled date in it, and be confirmed.
    const want = eventChips(row, wk, o.parkNames);
    if (!want.when || row.confirm !== "ok")
      out.push(
        `${at}: no longer on this weekend (canceled, moved or unconfirmed)`,
      );
    for (const k of ["when", "where", "asListed"] as const)
      if (it[k] !== want[k])
        out.push(`${at}: ${k} is "${it[k] ?? ""}"; the data says "${want[k]}"`);
  }
  return out;
}

/**
 * A list reel against the stored events: every item's raw values (its
 * when, where, title, town, venue and weekend days) must be exactly what the
 * data makes today, and the event still confirmed and scheduled that
 * weekend. A changed time, a moved place or a canceled date is a
 * problem. The shortened text on screen is made from these values, so
 * it can't be wrong while they're right (renderProblems checks that).
 */
function listDataProblems(
  spec: Pick<ReelSpec, "week" | "sub" | "items">,
  rows: readonly EventRow[],
  o: { now: Date; parkNames?: ReadonlyMap<string, string> },
): string[] {
  if (!spec.week) return ["a list reel needs its week"];
  const wk = weekendOfWeek(spec.week);
  const out: string[] = [];
  // It goes up Thursday night (a retry Friday is fine); by Saturday the
  // weekend has started, and after Sunday it's over.
  const today = pacific(o.now).date;
  if (today > wk.to) out.push(`the weekend is over (${wk.from} to ${wk.to})`);
  else if (today >= addDays(wk.from, 1))
    out.push(
      `the weekend has started (${wk.from} to ${wk.to}): a list goes up by Friday`,
    );
  if (spec.sub !== listDates(wk))
    out.push(`sub must be "${listDates(wk)}" (the weekend's dates)`);
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  // Each event must still be one the list may carry (kids', confirmed,
  // listed, not 13 and up, not canceled in its title...), not only
  // unchanged.
  const ok = listEligible(rows, { ...o, weekend: wk });
  const eligible = new Set(ok.order.map((e) => e.slug));
  const why = new Map(
    ok.left.map((l) => [
      l.slice(0, l.indexOf(":")),
      l.slice(l.indexOf(":") + 2),
    ]),
  );
  for (const it of spec.items) {
    const at = `#${it.n} ${it.name}`;
    const row = it.slug ? bySlug.get(it.slug) : undefined;
    if (!row) {
      out.push(`${at}: no stored event "${it.slug ?? ""}"`);
      continue;
    }
    const want = {
      ...eventChips(row, wk, o.parkNames),
      town: row.data.venue.town,
      venue: row.data.venue.name,
      eventKind: row.kind,
      days: scheduledDays(row, wk).join(","),
    };
    if (!want.when || row.confirm !== "ok")
      out.push(
        `${at}: no longer on this weekend (canceled, moved or unconfirmed)`,
      );
    else if (!eligible.has(row.slug))
      out.push(
        `${at}: can't be on the list anymore (${why.get(row.slug) ?? "not kids', not listed, or verified only on a listing"})`,
      );
    const have = { ...it, days: (it.days ?? []).join(",") };
    for (const k of [
      "when",
      "where",
      "asListed",
      "town",
      "venue",
      "eventKind",
      "days",
    ] as const)
      if (have[k] !== want[k])
        out.push(
          `${at}: ${k} is "${have[k] ?? ""}"; the data says "${want[k]}"`,
        );
  }
  return out;
}
