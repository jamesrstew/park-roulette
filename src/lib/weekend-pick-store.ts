import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  contactConsents,
  explorers,
  kidEvents,
  newsIssues,
  newsSettings,
  parks,
  smsOptOuts,
  smsProgramSends,
} from "@/db/schema";
import { alertLater } from "./alerts";
import { currentProfiles } from "./park-profiles-check";
import { featureDraw, monthOf } from "./season";
import { type CardInput, storeCard } from "./news/preview-store";
import { SITE_URL } from "./site";
import { conditionFromNws } from "@/components/news/WeatherCard";
import { airQuality } from "./news/airnow";
import { type Issue, IssueSchema } from "./news/issue";
import {
  type EventStatus,
  isFree,
  type StoredEvent,
  statusOn,
} from "./events/model";
import { indoorVenue, planHazards, planTiers } from "./news/issue-preview";
import type { Plan } from "./news/plan-types";
import { dayTier, type Hazard, type Tier } from "./news/tiers";
import { addDays, pacific } from "./news/time";
import { fetchAlerts, fetchForecast } from "./news/weather";
import {
  confirmedForTexts,
  sendingEnabled,
  sendProgramText,
  sendWithFallback,
} from "./texts-store";
import {
  beforeWindow,
  dryRunText,
  guardrailTrips,
  MONTHLY_CAP,
  type SendStops,
  stopRate,
  type TextDay,
  type TextEvent,
  weatherWord,
  type WeekInput,
  type WeekText,
  weekendText,
  windowMissed,
  windowOpen,
} from "./weekend-pick";

/**
 * The Friday Weekend Pick sender (Vercel cron every 15 minutes, gated in
 * code). One text per opted-in, confirmed number, from the week's SENT
 * issue's featured park. No sent issue, no text. Each (issue, number) is
 * claimed in sms_program_sends before the text goes (the idempotency
 * key), so a retry or an overlapping run never texts anyone twice.
 */

export type PickResult = {
  action: "idle" | "paused" | "skipped" | "sent" | "partial" | "dry_run";
  why: string;
  counts?: { sent: number; failed: number; skipped: number; waiting: number };
};

/** Stop starting new sends after this long (the route has 300 s). */
const BUDGET_MS = 240_000;

async function settings() {
  // Only the id: an insert through the schema names every column, so code
  // deployed before a column's migration would fail here (raw SQL doesn't).
  await db.execute(
    sql`insert into news_settings (id) values (1) on conflict do nothing`,
  );
  const [s] = await db
    .select({
      paused: newsSettings.textsPaused,
      dryRun: newsSettings.textsDryRun,
      clearedAt: newsSettings.textsGuardrailClearedAt,
    })
    .from(newsSettings)
    .where(eq(newsSettings.id, 1));
  return s;
}

async function takeLease(owner: string): Promise<boolean> {
  const got = await db
    .update(newsSettings)
    .set({
      textsLockUntil: sql`now() + interval '10 minutes'`,
      textsLockOwner: owner,
    })
    .where(
      and(
        eq(newsSettings.id, 1),
        sql`(${newsSettings.textsLockUntil} is null or ${newsSettings.textsLockUntil} < now())`,
      ),
    )
    .returning({ id: newsSettings.id });
  return got.length > 0;
}

async function releaseLease(owner: string) {
  await db
    .update(newsSettings)
    .set({ textsLockUntil: null, textsLockOwner: null })
    .where(and(eq(newsSettings.id, 1), eq(newsSettings.textsLockOwner, owner)));
}

/** The issue that went out this week (the Thursday before), or null. */
async function sentIssueFor(friday: string) {
  const thursday = addDays(friday, -1);
  const [r] = await db
    .select({
      body: newsIssues.sentBody,
      status: newsIssues.status,
      plan: newsIssues.plan,
    })
    .from(newsIssues)
    .where(eq(newsIssues.issueDate, thursday));
  if (!r || r.status !== "sent") return null;
  const body = IssueSchema.safeParse(r.body);
  return body.success
    ? {
        date: thursday,
        issue: body.data,
        plan: r.plan as Plan | null,
        sent: true,
      }
    : null;
}

/**
 * Dry run only, before any issue has gone out: the latest validated draft
 * for this week, else the latest validated draft of any date. Its text is
 * keyed to this week's Thursday, so a dry run never claims another week.
 */
async function draftIssueFor(friday: string) {
  const thursday = addDays(friday, -1);
  const rows = await db
    .select({
      date: newsIssues.issueDate,
      body: newsIssues.body,
      plan: newsIssues.plan,
    })
    .from(newsIssues)
    .where(
      and(
        eq(newsIssues.status, "draft"),
        sql`${newsIssues.report}->>'ok' = 'true'`,
      ),
    )
    .orderBy(
      sql`(${newsIssues.issueDate} = ${thursday}) desc`,
      desc(newsIssues.issueDate),
      desc(newsIssues.updatedAt),
    );
  for (const r of rows) {
    const body = IssueSchema.safeParse(r.body);
    // The draft's own week's tiers only fit its own dates.
    if (body.success)
      return {
        date: thursday,
        issue: body.data,
        plan: r.date === thursday ? (r.plan as Plan | null) : null,
        sent: false,
      };
  }
  return null;
}

/** Friday's fresh forecast for the weekend, as the text says it. */
export type Fresh = NonNullable<WeekInput["fresh"]>;

/**
 * Friday's fresh forecast for Bend: the weekend's words and highs, and
 * each day's tier (the same rules as the issue's plan: NWS text, alerts,
 * AirNow). A day NWS has no daytime period for is left out, so missing
 * data never changes the text.
 */
export async function freshWeekend(issueDate: string): Promise<Fresh | null> {
  const [forecast, alerts, air] = await Promise.all([
    fetchForecast().catch(() => ({}) as Record<string, never>),
    fetchAlerts().catch(() => ({}) as Record<string, never>),
    airQuality(issueDate).catch(() => null),
  ]);
  const periods = forecast.Bend;
  if (!periods?.length) return null;
  const days: TextDay[] = [];
  const tiers: Partial<Record<string, Tier>> = {};
  const hazards: Partial<Record<string, Hazard[]>> = {};
  for (const date of [addDays(issueDate, 2), addDays(issueDate, 3)]) {
    const p = periods.find(
      (x) => x.isDaytime && x.startTime.slice(0, 10) === date,
    );
    if (!p) continue;
    const pop = p.probabilityOfPrecipitation?.value ?? null;
    const { condition, icon } = conditionFromNws(p.shortForecast, pop);
    const night = periods.find(
      (x) => !x.isDaytime && x.startTime.slice(0, 10) === date,
    );
    days.push({
      date,
      word: weatherWord(condition),
      high: Math.round(p.temperature),
      card: {
        condition,
        icon,
        low: night ? Math.round(night.temperature) : null,
      },
    });
    const t = dayTier({
      date,
      periods,
      alerts: alerts.Bend ?? [],
      aqi: {
        forecast: air?.forecast[date] ?? null,
        observed: air?.observed ?? null,
      },
    });
    tiers[date] = t.tier;
    hazards[date] = t.disruptive.map((f) => f.hazard);
  }
  return days.length ? { days, tiers, hazards } : null;
}

/**
 * The issue's outings that may ride along in the text: this Saturday or
 * Sunday, and, when stored as an event, still scheduled that day, still
 * confirmed on its official page (the nightly check), and still listing
 * that day; its time is the stored one (current), not the issue's. In the
 * writer's order.
 * `indoor` only when the stored event says so (an indoor weekend never
 * offers a parade). `free` only when it's free for everyone: the issue
 * prints just "Free" and the stored event, if any, agrees.
 */
export async function textEvents(
  issueDate: string,
  outings: NonNullable<Issue["weekend"]>,
): Promise<TextEvent[]> {
  const weekend = [addDays(issueDate, 2), addDays(issueDate, 3)];
  const slugs = outings.flatMap((o) => (o.event ? [o.event] : []));
  const rows = slugs.length
    ? await db
        .select({
          slug: kidEvents.slug,
          data: kidEvents.data,
          status: kidEvents.status,
          confirm: kidEvents.confirm,
        })
        .from(kidEvents)
        .where(inArray(kidEvents.slug, slugs))
    : [];
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return outings.flatMap((o) => {
    if (!weekend.includes(o.day)) return [];
    const row = o.event ? bySlug.get(o.event) : undefined;
    const data = row?.data as StoredEvent | undefined;
    let date: StoredEvent["dates"][number] | undefined;
    if (o.event) {
      if (!row || !data || row.confirm !== "ok") return [];
      if (statusOn(data, o.day, row.status as EventStatus) !== "scheduled")
        return [];
      // Still on that day, and its time as the event now stands (the
      // nightly check keeps it current; the issue's may be stale).
      date = data.dates?.find((d) => d.day === o.day);
      if (!date) {
        console.info(`[texts] event ${o.event} no longer lists ${o.day}`);
        return [];
      }
    }
    const free =
      /^free\.?$/i.test((o.cost ?? "").trim()) && (!data || isFree(data));
    return [
      {
        name: o.name,
        day: o.day,
        time: date?.start
          ? clock(date.start) + (date.end ? ` to ${clock(date.end)}` : "")
          : o.time,
        town: o.town,
        free,
        indoor: data?.setting === "indoor",
      },
    ];
  });
}

/** "10:30" as "10:30 am", "12:00" as "noon", "14:00" as "2 pm". */
function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (h === 12 && m === 0) return "noon";
  const hour = h % 12 || 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** Does the issue page answer 200? Checked in production only. */
async function linkOk(url: string): Promise<boolean> {
  if (process.env.VERCEL_ENV !== "production") return true;
  try {
    const r = await fetch(url, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    return r.status === 200;
  } catch {
    return false;
  }
}

/** Over this, WhatsApp and some phones drop a link preview's image. */
const PREVIEW_MAX_BYTES = 600 * 1024;

/** The issue's 1200x630 preview picture (the page's og:image). */
export function previewImageUrl(issueDate: string): string {
  return `${SITE_URL}/newsletter/${issueDate}/preview.jpg`;
}

/** The Friday text's picture (its MMS): the Weekend Pick card. */
export function cardUrl(issueDate: string, key: string): string {
  return `${SITE_URL}/newsletter/${issueDate}/card/${key}.jpg`;
}

/**
 * The issue page's link preview: the page names it as its og:image, and
 * it loads as a JPEG under 600 KB. Production only; a problem alerts
 * James and the text goes without its picture (never held).
 */
export async function previewProblem(page: string): Promise<string | null> {
  if (process.env.VERCEL_ENV !== "production") return null;
  const date = page.split("/").pop()!;
  const img = previewImageUrl(date);
  try {
    const html = await fetch(page, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    }).then((r) => r.text());
    if (!html.includes(`content="${img}"`))
      return "The issue page doesn't name its preview image as og:image.";
    const r = await fetch(img, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const bytes = (await r.arrayBuffer()).byteLength;
    if (!r.ok) return `Its preview image answered ${r.status}.`;
    if (r.headers.get("content-type") !== "image/jpeg")
      return "Its preview image isn't a JPEG.";
    if (bytes > PREVIEW_MAX_BYTES)
      return `Its preview image is ${Math.round(bytes / 1024)} KB (over 600).`;
    return null;
  } catch (e) {
    return `The preview check failed (${(e as Error)?.name}).`;
  }
}

/** The week's text, or null with why (closed park, nothing fits...). */
export async function weekText(
  friday: string,
  {
    dryRun = false,
    fresh = freshWeekend,
  }: {
    dryRun?: boolean;
    /** Friday's forecast (tests pass their own). */
    fresh?: (issueDate: string) => Promise<Fresh | null>;
  } = {},
): Promise<
  | {
      issueDate: string;
      text: string;
      update: string | null;
      plan: WeekText["plan"];
      days: WeekText["days"];
      place: WeekText["place"];
      either: boolean;
      sent: boolean;
    }
  | { why: string }
> {
  // A real run needs the sent issue; a dry run may test on a draft.
  const sent =
    (await sentIssueFor(friday)) ??
    (dryRun ? await draftIssueFor(friday) : null);
  if (!sent)
    return {
      why: dryRun
        ? "No issue went out this week and there's no validated draft, so no dry-run text."
        : "No issue went out this week, so no text.",
    };
  const slug = sent.issue.wheel_pick.park;
  const [park] = await db
    .select({
      id: parks.id,
      name: parks.name,
      city: parks.city,
      slug: parks.slug,
      features: parks.features,
      status: parks.status,
    })
    .from(parks)
    .where(and(eq(parks.slug, slug), isNotNull(parks.approvedAt)));
  const week = weekendText({
    issueDate: sent.date,
    days: sent.issue.weekend_ahead?.days,
    tiers: planTiers(sent.plan),
    hazards: planHazards(sent.plan),
    park: park ?? null,
    indoor: (() => {
      const v = indoorVenue(sent.issue);
      return v ? { name: v.short, city: v.city } : null;
    })(),
    events: await textEvents(sent.date, sent.issue.weekend ?? []).catch((e) => {
      console.error("[texts] events", e);
      alertLater({
        key: `texts:events:${sent.date}`,
        subject: "Weekend Pick: couldn't read this week's events",
        text: `The text went without an event (${(e as Error)?.message ?? e}).`,
        everyMinutes: 24 * 60,
      });
      return [];
    }),
    fresh: await fresh(sent.date).catch(() => null),
    // Season draws, as the issue's plan was made (never today's switch):
    // fit words only for what's worth it on the day to go, from the same
    // live profiles the plan read.
    ...(sent.plan?.season_draws
      ? await (async () => {
          const traits = (await currentProfiles(new Date())).get(slug)?.traits;
          return {
            featureDraw: (f: string, day: string) =>
              featureDraw(f, [monthOf(day)], traits),
          };
        })()
      : {}),
  });
  if (!week)
    return {
      why: park
        ? `No text fits for ${park.name}, this week's featured park (closed, or the text won't fit in 300 characters).`
        : `The featured park ${slug} isn't on the map, and there's no Indoor pick to text.`,
    };
  // The page the short link lands on (a dry run's draft has none yet).
  const url = `${SITE_URL}/newsletter/${sent.date}`;
  if (sent.sent && !(await linkOk(url)))
    return { why: `The issue page ${url} didn't answer 200.` };
  return {
    issueDate: sent.date,
    text: week.text,
    update: week.update,
    plan: week.plan,
    days: week.days,
    place: week.place,
    either: week.either,
    sent: sent.sent,
  };
}

/** Numbers that are on and have had their confirmation text. */
async function audience(): Promise<string[]> {
  const rows = await db.execute<{ address: string }>(sql`
    select address from (
      select distinct on (address) address, action
      from ${contactConsents}
      where channel = 'sms' and action in ('opt_in', 'opt_out')
      order by address, id desc
    ) last
    where action = 'opt_in'
      and not exists (select 1 from ${smsOptOuts} o where o.phone = last.address)`);
  const out: string[] = [];
  for (const r of rows)
    if (await confirmedForTexts(r.address)) out.push(r.address);
  return out;
}

/** Admins' own numbers, minus any on the STOP list: the dry run's only recipients. */
async function adminNumbers(): Promise<string[]> {
  const rows = await db
    .select({ phone: explorers.phone })
    .from(explorers)
    .where(
      and(
        eq(explorers.isAdmin, true),
        isNotNull(explorers.phone),
        sql`not exists (select 1 from ${smsOptOuts} o where o.phone = ${explorers.phone})`,
      ),
    );
  return rows.map((r) => r.phone!);
}

/** Weekend Picks this number got this calendar month (Pacific). */
async function sentThisMonth(phone: string, friday: string): Promise<number> {
  const [c] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(smsProgramSends)
    .where(
      and(
        eq(smsProgramSends.phone, phone),
        eq(smsProgramSends.status, "sent"),
        sql`to_char(${smsProgramSends.issueDate}, 'YYYY-MM') = ${friday.slice(0, 7)}`,
      ),
    );
  return c.n;
}

/** Opt-outs that aren't a person saying no (for the guardrail). */
const NOT_A_STOP = [
  "number_changed",
  "account_deleted",
  "confirmation_failed",
  "undeliverable",
];

/**
 * STOP rates of the last completed sends (newest first): any opt-out by
 * their numbers in the 3 days after each send (STOP, a stop in words,
 * "Stop texts" in settings, a STOP only Twilio heard), over the numbers
 * reached. Only sends after `since` (an admin turning texts back on).
 */
export async function recentStopRates(
  before: string,
  since: Date | null = null,
): Promise<SendStops[]> {
  const after = since
    ? sql`and ${smsProgramSends.sentAt} > ${since.toISOString()}`
    : sql``;
  const weeks = await db.execute<{ d: string }>(sql`
    select distinct ${smsProgramSends.issueDate} as d
    from ${smsProgramSends}
    where ${smsProgramSends.status} = 'sent'
      and ${smsProgramSends.issueDate} < ${before} ${after}
    order by d desc
    limit 2`);
  const rates: SendStops[] = [];
  for (const { d } of weeks) {
    const [r] = await db.execute<{ sent: number; stops: number }>(sql`
      select count(*)::int as sent,
        count(*) filter (where exists (
          select 1 from ${contactConsents} c
          where c.channel = 'sms' and c.action = 'opt_out'
            and c.address = s.phone
            and c.source not in (${sql.join(
              NOT_A_STOP.map((x) => sql`${x}`),
              sql`, `,
            )})
            and c.created_at >= s.sent_at
            and c.created_at < s.sent_at + interval '3 days'
        ))::int as stops
      from ${smsProgramSends} s
      where s.issue_date = ${d} and s.status = 'sent' ${since ? sql`and s.sent_at > ${since.toISOString()}` : sql``}`);
    rates.push({ sent: r.sent, stops: r.stops });
  }
  return rates;
}

/** The words already sent this week (real or dry run), if any. */
async function textSoFar(
  issueDate: string,
  dryRun: boolean,
): Promise<string | null> {
  const [r] = await db
    .select({ body: smsProgramSends.body })
    .from(smsProgramSends)
    .where(
      and(
        eq(smsProgramSends.issueDate, issueDate),
        isNotNull(smsProgramSends.body),
        inArray(
          smsProgramSends.status,
          // "logged" rows come only from dry runs (a real run never
          // starts with sending off).
          dryRun ? ["dry_run", "logged"] : ["sending", "sent", "failed"],
        ),
      ),
    )
    .orderBy(smsProgramSends.id)
    .limit(1);
  return r?.body ?? null;
}

type WeekRecord = NonNullable<Plan["text_week"]>;

/** The week's frozen words and picture key, if a real run decided them. */
async function weekRecord(issueDate: string): Promise<WeekRecord | null> {
  const [r] = await db
    .select({ rec: sql<WeekRecord | null>`${newsIssues.plan}->'text_week'` })
    .from(newsIssues)
    .where(eq(newsIssues.issueDate, issueDate));
  return r?.rec?.text ? r.rec : null;
}

/** A later run stored the card the first run couldn't. */
async function saveWeekCard(issueDate: string, key: string) {
  await db
    .update(newsIssues)
    .set({
      plan: sql`jsonb_set(${newsIssues.plan}, '{text_week,card}', ${JSON.stringify(key)}::jsonb)`,
    })
    .where(
      and(
        eq(newsIssues.issueDate, issueDate),
        sql`${newsIssues.plan}->'text_week'->'card' = 'null'::jsonb`,
      ),
    );
}

/** Freeze the week's record; false when another run froze one first. */
async function saveWeekRecord(issueDate: string, rec: WeekRecord) {
  const done = await db
    .update(newsIssues)
    .set({
      plan: sql`jsonb_set(coalesce(${newsIssues.plan}, '{}'::jsonb), '{text_week}', ${JSON.stringify(rec)}::jsonb)`,
    })
    .where(
      and(
        eq(newsIssues.issueDate, issueDate),
        sql`${newsIssues.plan}->'text_week' is null`,
      ),
    )
    .returning({ id: newsIssues.issueDate });
  return done.length > 0;
}

/**
 * Friday's forecast changed the plan: the issue page shows a "Friday
 * update" line (stored once, on the issue's plan, by a real run only).
 */
async function noteFridayUpdate(
  issueDate: string,
  words: string,
  plan: WeekText["plan"],
) {
  await db
    .update(newsIssues)
    .set({
      plan: sql`jsonb_set(coalesce(${newsIssues.plan}, '{}'::jsonb), '{friday_update}', ${JSON.stringify({ words, plan, at: new Date().toISOString() })}::jsonb)`,
    })
    .where(
      and(
        eq(newsIssues.issueDate, issueDate),
        sql`${newsIssues.plan}->'friday_update' is null`,
      ),
    );
}

/**
 * One run: Friday, 3:30 pm to 5 pm Pacific, at most 5 a month, never
 * twice a week. Before 3:30 it does nothing; from 5 pm it marks whoever
 * is left as skipped.
 */
export async function runWeekendPick(
  now = new Date(),
  opts: {
    budgetMs?: number;
    /** Friday's forecast (tests pass their own). */
    fresh?: (issueDate: string) => Promise<Fresh | null>;
  } = {},
): Promise<PickResult> {
  const p = pacific(now);
  if (p.weekday !== 5)
    return { action: "idle", why: "Not Friday in Pacific time." };
  if (beforeWindow(now))
    return { action: "idle", why: "Before 3:30 pm Pacific." };
  const s = await settings();
  if (s.paused)
    return { action: "paused", why: "The Weekend Pick kill switch is on." };
  // Off means off: a real run never "logs" sends that count as sent.
  if (!s.dryRun && !sendingEnabled())
    return {
      action: "paused",
      why: "Sending is off (TEXTS_SENDING_ENABLED), and dry run is off.",
    };
  const owner = randomUUID();
  if (!(await takeLease(owner)))
    return { action: "idle", why: "Another run has the lease." };
  try {
    return await run(p.date, now, s, opts.budgetMs ?? BUDGET_MS, opts.fresh);
  } finally {
    await releaseLease(owner);
  }
}

/** Re-read the kill switch every this many numbers. */
const RECHECK_EVERY = 25;

async function run(
  friday: string,
  now: Date,
  s: Awaited<ReturnType<typeof settings>>,
  budgetMs: number,
  fresh?: (issueDate: string) => Promise<Fresh | null>,
): Promise<PickResult> {
  const { dryRun } = s;
  const started = Date.now();
  /** The run's clock: `now`, moving with real time. */
  const clock = () => new Date(now.getTime() + (Date.now() - started));
  // The guardrail: two sends in a row at 1% STOP or more (3 STOPs at
  // least) pause the texts.
  const sends = await recentStopRates(addDays(friday, -1), s.clearedAt);
  if (guardrailTrips(sends)) {
    const said = sends
      .slice(0, 2)
      .map(
        (r) =>
          `${(stopRate(r.sent, r.stops) * 100).toFixed(1)}% (${r.stops} of ${r.sent})`,
      )
      .join(" and ");
    await db
      .update(newsSettings)
      .set({
        textsPaused: true,
        textsPausedReason: `STOP rate ${said} on the last two sends.`,
      })
      .where(eq(newsSettings.id, 1));
    alertLater({
      key: `texts:guardrail:${friday}`,
      subject: "Weekend Pick paused: 3+ STOPs and over 1%, twice",
      text: `The last two Weekend Picks had STOP rates of ${said}, so texts are paused (news_settings.texts_paused). Look at the texts before turning them back on in /admin.`,
      everyMinutes: 7 * 24 * 60,
    });
    return { action: "paused", why: "STOP-rate guardrail tripped." };
  }
  const made = await weekText(friday, { dryRun, fresh });
  if ("why" in made) {
    alertLater({
      key: `texts:skip:${friday}`,
      subject: "No Weekend Pick this week",
      text: made.why,
      everyMinutes: 7 * 24 * 60,
    });
    return { action: "skipped", why: made.why };
  }
  // The card drawn from this run's own text.
  const card: CardInput = {
    kind: made.plan.kind,
    goDate: made.plan.kind === "park" && !made.either ? made.plan.date : null,
    title: made.place.name,
    town: made.place.city,
    days: made.days.flatMap((d) =>
      d.card ? [{ date: d.date, high: d.high, ...d.card }] : [],
    ),
  };
  const tag = dryRun ? "dry:" : "";
  /** Draw and store a card (two tries): its key, or null (alerted). */
  const drawn = async (input: CardInput): Promise<string | null> => {
    let err: unknown;
    for (let i = 0; i < 2; i++)
      try {
        const c = await storeCard(made.issueDate, input);
        if (c.photoMissed)
          alertLater({
            key: `texts:${tag}photo:${made.issueDate}`,
            subject: "Weekend Pick: the park photo didn't load",
            text: "The text's picture went out with the crayon playground instead of the park photo.",
            everyMinutes: 24 * 60,
          });
        return c.key;
      } catch (e) {
        err = e;
      }
    console.error("[texts] card", err);
    alertLater({
      key: `texts:${tag}preview:${made.issueDate}`,
      subject: "Weekend Pick: the text's picture has a problem",
      text: `The picture didn't render or store (${(err as Error)?.message ?? err}). Texts go as plain SMS until a later run stores it.`,
      everyMinutes: 24 * 60,
    });
    return null;
  };
  // The week's words and picture. A real week is decided once, by the
  // first real run inside the window, and frozen on the issue (text_week):
  // every later run sends exactly those words, and the picture drawn from
  // the frozen card input (a run that couldn't store it is retried by the
  // next, same input, same card). A dry run decides only for itself.
  let text: string;
  let key: string | null;
  if (dryRun) {
    text = (await textSoFar(made.issueDate, true)) ?? made.text;
    key = made.sent && text === made.text ? await drawn(card) : null;
  } else {
    const kept = await weekRecord(made.issueDate);
    const legacy = kept ? null : await textSoFar(made.issueDate, false);
    if (kept) {
      text = kept.text;
      key = kept.card;
      if (!key && kept.input && made.sent) {
        key = await drawn(kept.input);
        if (key) await saveWeekCard(made.issueDate, key);
      }
    } else if (legacy) {
      // Sent before records existed: same words, no picture.
      text = legacy;
      key = null;
    } else if (windowMissed(clock())) {
      // Past the window with nothing decided: nobody gets a text, so
      // nothing is decided (the loop marks everyone skipped).
      text = made.text;
      key = null;
    } else {
      const mine: WeekRecord = {
        text: made.text,
        card: made.sent ? await drawn(card) : null,
        input: card,
        at: new Date().toISOString(),
      };
      const won = await saveWeekRecord(made.issueDate, mine);
      const rec = won ? mine : ((await weekRecord(made.issueDate)) ?? mine);
      text = rec.text;
      key = rec.card;
      // The run that decided the week notes Friday's update for the page.
      if (won && made.update)
        await noteFridayUpdate(made.issueDate, made.update, made.plan);
    }
  }
  const week = { ...made, text };
  const mediaUrl = key ? cardUrl(week.issueDate, key) : undefined;
  if (week.sent && !dryRun) {
    // The link's own preview (saved contacts see it too): alert only.
    const preview = await previewProblem(
      `${SITE_URL}/newsletter/${week.issueDate}`,
    );
    if (preview)
      alertLater({
        key: `texts:link-preview:${week.issueDate}`,
        subject: "Weekend Pick: the link preview has a problem",
        text: `${preview} The texts still go with their picture; only the link's preview is affected.`,
        everyMinutes: 24 * 60,
      });
  }
  const numbers = dryRun ? await adminNumbers() : await audience();
  if (dryRun && !numbers.length) {
    console.info(`[texts] dry run, no admin number; the text: ${week.text}`);
  }
  const done = await db
    .select({ phone: smsProgramSends.phone })
    .from(smsProgramSends)
    .where(
      and(
        eq(smsProgramSends.issueDate, week.issueDate),
        inArray(smsProgramSends.phone, numbers.length ? numbers : [""]),
      ),
    );
  const seen = new Set(done.map((d) => d.phone));
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let waiting = 0;
  let stopped = false;
  let i = 0;
  for (const phone of numbers) {
    if (seen.has(phone)) continue;
    if (stopped || Date.now() - started > budgetMs) {
      waiting++;
      continue;
    }
    // The kill switch, mid-send.
    if (++i % RECHECK_EVERY === 0 && (await settings()).paused) {
      stopped = true;
      waiting++;
      continue;
    }
    const at = clock();
    const mark = (status: "skipped", reason: string) =>
      db
        .insert(smsProgramSends)
        .values({ issueDate: week.issueDate, phone, status, reason })
        .onConflictDoNothing();
    if (windowMissed(at)) {
      await mark("skipped", "missed the 5 pm Friday window");
      skipped++;
      continue;
    }
    if (!windowOpen(at)) {
      waiting++;
      continue;
    }
    if (!dryRun && (await sentThisMonth(phone, friday)) >= MONTHLY_CAP) {
      await mark("skipped", "five this month already");
      skipped++;
      continue;
    }
    // No opt-out line in the Friday text: the confirmation (the welcome
    // text) carries the full opt-out words, and replying stop always works.
    const body = week.text;
    // The idempotency key: claim (issue, number) before the text goes.
    const claimed = await db
      .insert(smsProgramSends)
      .values({
        issueDate: week.issueDate,
        phone,
        status: "sending",
        body,
      })
      .onConflictDoNothing()
      .returning({ id: smsProgramSends.id });
    if (!claimed.length) continue;
    const r = dryRun
      ? await sendWithFallback(phone, dryRunText(week.text), {
          enabled: sendingEnabled(),
          mediaUrl,
        })
      : await sendProgramText(phone, body, { mediaUrl });
    const status = !r.ok
      ? "failed"
      : r.logged
        ? "logged"
        : dryRun
          ? "dry_run"
          : "sent";
    await db
      .update(smsProgramSends)
      .set({
        status,
        twilioSid: r.ok ? (r.sid ?? null) : null,
        reason: r.ok
          ? r.logged
            ? "logged (sending off)"
            : r.smsFallback
              ? "picture refused: went as SMS"
              : null
          : r.why,
        errorCode: r.ok ? null : (r.code ?? null),
        sentAt: r.ok && !r.logged ? sql`now()` : null,
      })
      .where(eq(smsProgramSends.id, claimed[0].id));
    if (r.ok) sent++;
    else failed++;
  }
  const counts = { sent, failed, skipped, waiting };
  if (failed)
    alertLater({
      key: `texts:failed:${week.issueDate}`,
      subject: `Weekend Pick: ${failed} text(s) failed`,
      text: `This week's Weekend Pick failed for ${failed} number(s). They won't be retried this week. Check Twilio's message logs.`,
      everyMinutes: 60,
    });
  if (stopped)
    return {
      action: "paused",
      why: `The kill switch went on mid-send: ${sent} sent, ${waiting} not sent.`,
      counts,
    };
  if (!waiting && (sent || skipped || failed)) {
    // Rows a killed run left in "sending" (never retried: at most once).
    const [stuck] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(smsProgramSends)
      .where(
        and(
          eq(smsProgramSends.issueDate, week.issueDate),
          eq(smsProgramSends.status, "sending"),
        ),
      );
    alertLater({
      key: `texts:${tag}done:${week.issueDate}`,
      subject: dryRun
        ? "Weekend Pick dry run done"
        : sent
          ? "Weekend Pick sent"
          : "Weekend Pick: nothing sent this run",
      text: `${dryRun ? "Dry run (admins only). " : ""}${sent} sent, ${failed} failed, ${skipped} skipped this run.${stuck.n ? ` ${stuck.n} stuck mid-send (status "sending"): they may or may not have gone; check Twilio's logs.` : ""}${dryRun && !sendingEnabled() ? " Sending is off (TEXTS_SENDING_ENABLED), so these were only logged." : ""}\n\n${week.text}`,
      everyMinutes: 24 * 60,
    });
  }
  return {
    action: dryRun ? "dry_run" : waiting ? "partial" : sent ? "sent" : "idle",
    why: `${sent} sent, ${failed} failed, ${skipped} skipped, ${waiting} waiting.`,
    counts,
  };
}
