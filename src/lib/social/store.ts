import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  alertLog,
  kidEvents,
  newsIssues,
  newsSettings,
  parks,
  placesUsage,
  socialPhotoChecks,
  socialPosts,
} from "@/db/schema";
import { alertLater } from "@/lib/alerts";
import { toRow } from "@/lib/events/store";
import { listed } from "@/lib/events/state";
import { pacificAt, upcomingDates } from "@/lib/events/model";
import { fetchForecast, weekendForecast } from "@/lib/news/weather";
import {
  CATALOG,
  type Catalog,
  type CatalogPhoto,
  isClosedPark,
  photoUrls,
  socialPhoto,
} from "@/lib/news/catalog";
import { fetchPage } from "@/lib/news/fetcher";
import { UA } from "@/lib/news/ua";
import { IssueSchema, type Issue } from "@/lib/news/issue";
import { addDays, pacific, pacificInstant } from "@/lib/news/time";
import { normalizeText, type Fetcher } from "@/lib/news/validate";
import { SITE_URL } from "@/lib/site";
import { oneLinerIn, postTraitsIn } from "@/lib/park-profiles";
import {
  featureDraw,
  type MediaSeasonName,
  mediaInSeason,
  mediaSeasonText,
  outingMonths,
} from "@/lib/season";
import {
  getSeasonPhrasesRefuse,
  recordPhraseFindings,
} from "@/lib/season-phrases-store";
import { currentProfiles } from "@/lib/park-profiles-check";
import { type RecentIdea, themesFor } from "./at-home";
import { listableParks } from "./candidates";
import { composeStory, composeTeaser, type ParkInfo } from "./compose";
import { type EchoFrame, runEchoes } from "./echo";
import {
  eventAnchors,
  eventAnchorsAllowed,
  indoorAnchors,
  weekendOf,
  mashupCopy,
  PAIRS_MIN,
  type Weather,
  weekendWeather,
  holidayBreak,
  type MashupHistory,
  type MashupTheme,
  MASHUP_THEMES,
  mashupParity,
  postableParks,
  withCardLines,
  THEME_LABEL,
} from "./mashup";
import { makeMashup } from "./mashup-make";
import { planMonths, restroomRule, venueHolds } from "./plan-months";
import { openerFor, previousOpener } from "./greeting";
import { eventHolds, eventInputs } from "./mashup-events";
import {
  PlacesError,
  placeHours,
  placesKey,
  placeTexts,
  themePlaces,
} from "./places";
import {
  composeMashup,
  type MashupRow,
  rowFacts,
  rowsOf,
  rowTags,
} from "./compose";
import {
  fitRoundup,
  pickWeekEvents,
  roundupWindow,
  withHostTags,
} from "./roundup";
import {
  type Tag,
  igLinksIn,
  mentionProblems,
  parkTag,
  publishCaption,
  REGISTRY,
  postHandles,
  siteDomain,
  withoutMentions,
} from "./handles";
import {
  businessDiscovery,
  containerStatus,
  createContainer,
  facebookPost,
  GraphError,
  type GraphOpts,
  graphWhy,
  mediaLink,
  publishContainer,
  publishingQuota,
  publishRetryable,
  searchAudio,
} from "./graph";
import parksJson from "../../../data/parks.json";
import { privateLink } from "@/lib/photos";
import {
  hasReel,
  neverWentOut,
  reelFactsProblem,
  reelReport,
  type ReelReport,
  type SkipWhy,
} from "@/lib/reels/autopost";
import { musicKeyword } from "@/lib/reels/list-format";
import {
  carouselMismatch,
  pairingMusicKeyword,
  pairingRows,
} from "@/lib/reels/pairing";
import { parseSpec, renderProblems, type ReelSpec } from "@/lib/reels/spec";
import { NAME_DAYS } from "@/lib/pairing-pages";
import {
  AUDIO_REPEAT_POSTS,
  pickAudio,
  pickUsable,
  readPick,
} from "@/lib/reels/music";
import { markAutoPosted } from "@/lib/reels/store";
import { receiptHolds } from "./graded-receipt";
import { previewKey } from "./key";
import { type LayoutProblem, layoutErrors, problemLines } from "./layout-check";
import type { NewsPage } from "./bend-news";
import {
  DRAW_METHOD,
  fbCaptionFor,
  PHOTO_RULE_FROM,
  photoClear,
  type PhotoVerdicts,
  verdictsOf,
  withPostLink,
} from "./links";
import { expireSocial, photoSeasons, verdictRows } from "./public";
import { storyPickBoxes, storyShowsPhoto } from "@/components/social/fit";
import {
  COPY,
  CREATE_LEAD_MIN,
  DAILY_PUBLISH_LIMIT,
  DATED_LEAD_HOURS,
  EVENTS_MAKE_LEAD_MIN,
  HASHTAGS,
  IDEA_COOLDOWN_WEEKS,
  IDEA_ICONS,
  MASHUP_MAKE_FROM,
  ideaLimitsText,
  ITEM_ICONS,
  LATE_LIMIT_MIN,
  mondayOf,
  OVERLAP_POSTS,
  PARK_COOLDOWN_WEEKS,
  PARK_POST_RETIRED,
  PARK_POST_RETIRED_WHY,
  PHOTO_CHECKS_PER_PLAN,
  PHOTO_REHASH_PER_PLAN,
  SENTENCE_MAX_WORDS,
  photoCredit,
  PHOTO_LOOK,
  type PhotoLook,
  type PhotoRef,
  type PostKind,
  type PostSpec,
  slotFor,
  SLOTS,
  type WeekDraft,
} from "./model";
import { PostDraft } from "./model";
import type { MediaFile, Rendered } from "./render";
import {
  dmsOn,
  storyDmsOn,
  envKilled,
  facebookOn,
  getReelsMode,
  getSeasonDrawsOn,
  seasonDrawsState,
  getSocialSettings,
  graphOpts,
  pageIdEnv,
  type ReelsMode,
} from "./settings";
import {
  holidayIn,
  mashupProblems,
  type PostReport,
  type RecentPost,
  type SocialCtx,
  stillTrue,
  textProblems,
  validatePost,
} from "./validate";

/**
 * Instagram in the database: the plan the Sunday routine reads, storing
 * its drafts (rendered once, by hash), the vision check's verdicts, the
 * Thursday teaser and Friday Story made from the sent issue, and the
 * publisher (create in one run, publish in a later one). Rendering is
 * imported lazily, so nothing here pulls sharp into a page.
 */

const render = () => import("./render");

// --- Context -------------------------------------------------------------------

const LIVE = ["queued", "creating", "publishing", "published", "dry_run"];

/** One park a week: the Monday park post is retired (model.ts). */
const RETIRED = PARK_POST_RETIRED_WHY;

async function parkInfos(): Promise<Map<string, ParkInfo>> {
  const rows = await db
    .select({
      slug: parks.slug,
      name: parks.name,
      city: parks.city,
      address: parks.address,
      status: parks.status,
      play: parks.play,
      features: parks.features,
      approvedAt: parks.approvedAt,
    })
    .from(parks);
  return new Map(
    rows.map(({ approvedAt, ...p }) => [
      p.slug,
      { ...p, approved: approvedAt != null },
    ]),
  );
}

async function eventRows() {
  const rows = await db.select().from(kidEvents);
  return new Map(rows.map((r) => [r.slug, toRow(r)]));
}

type PostRow = typeof socialPosts.$inferSelect;

async function recentPosts(limit = OVERLAP_POSTS): Promise<PostRow[]> {
  return (
    db
      .select()
      .from(socialPosts)
      // A reel's spec is a reel spec (lib/reels/spec.ts), not a PostSpec.
      .where(
        and(inArray(socialPosts.status, LIVE), ne(socialPosts.kind, "reel")),
      )
      .orderBy(desc(socialPosts.publishAt))
      .limit(limit)
  );
}

/** A pairing reel post's spec (a reel spec of kind pairing), or null. */
function pairingSpecOf(r: { kind: string; spec: unknown }): ReelSpec | null {
  if (r.kind !== "reel") return null;
  const parsed = parseSpec(r.spec);
  return parsed.ok && parsed.spec.kind === "pairing" && parsed.spec.pairing
    ? parsed.spec
    : null;
}

/**
 * Parks on Instagram in the cooldown, not counting one slot (a re-draft).
 * A pairing reel's parks count as its carousel's would; other reels don't.
 */
export async function coolingParks(
  day: string,
  except?: { kind: PostKind; slotDate: string },
): Promise<Set<string>> {
  const rows = await db
    .select({
      kind: socialPosts.kind,
      slotDate: socialPosts.slotDate,
      spec: socialPosts.spec,
    })
    .from(socialPosts)
    .where(
      and(
        // A pairing reel whose publish never answered may be up: its
        // parks count (its carousel was skipped for it).
        or(
          inArray(socialPosts.status, LIVE),
          and(
            eq(socialPosts.kind, "reel"),
            eq(socialPosts.status, "failed"),
            sql`${socialPosts.report} ->> 'unconfirmed' = 'true'`,
          ),
        ),
        gte(socialPosts.slotDate, addDays(day, -7 * PARK_COOLDOWN_WEEKS)),
      ),
    );
  return new Set(
    rows
      .filter(
        (r) =>
          !(
            except &&
            (r.kind === except.kind ||
              (except.kind === "mashup" && r.kind === "reel")) &&
            r.slotDate === except.slotDate
          ),
      )
      .flatMap((r) => {
        if (r.kind !== "reel") return (r.spec as PostSpec).facts.parks;
        const p = pairingSpecOf(r);
        return p
          ? pairingRows(p)
              .filter((x) => x.kind === "park")
              .map((x) => x.parkSlug)
          : [];
      }),
  );
}

/**
 * Parks the carousels steer clear of: on Instagram in the cooldown (past
 * teasers' and Stories' parks among them), and the last sent issue's
 * Wheel Pick even if its teaser never went out. This week's Wheel Pick
 * is chosen Thursday, after the carousels, so it's the pick that steers
 * clear of them (news/cooldowns.ts wheelPick, onInstagram).
 */
async function instagramCooling(
  day: string,
  except?: { kind: PostKind; slotDate: string },
): Promise<Set<string>> {
  const [cooling, featured] = await Promise.all([
    coolingParks(day, except),
    lastFeatured(),
  ]);
  if (featured) cooling.add(featured);
  return cooling;
}

/** "At home" ideas in the 12-week cooldown, not counting one slot (a re-draft). */
async function recentIdeas(
  day: string,
  exceptSlot: string,
): Promise<RecentIdea[]> {
  const rows = await db
    .select({ slotDate: socialPosts.slotDate, spec: socialPosts.spec })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "at_home"),
        inArray(socialPosts.status, LIVE),
        gte(socialPosts.slotDate, addDays(day, -7 * IDEA_COOLDOWN_WEEKS)),
      ),
    );
  return rows
    .filter((r) => r.slotDate !== exceptSlot)
    .flatMap((r) => {
      const f = (r.spec as PostSpec).facts;
      return (f.ideas ?? []).map((title, i) => ({
        title,
        text: f.ideaTexts?.[i] ?? title,
      }));
    });
}

/**
 * The people check, for drawing a photo now: the verdicts (a flag at any
 * size, decision 13: never used again, whatever a later look says) and,
 * per URL, the sha256 of its newest clear look that still counts (from
 * the full-size look on, its bytes still loading).
 */
type Verdicts = {
  draw: PhotoVerdicts;
  clearSha: Map<string, string>;
  /** URLs whose clear look went stale (the file changed on its site). */
  stale: Set<string>;
};

async function photoVerdicts(): Promise<Verdicts> {
  const rows = await verdictRows();
  const draw = verdictsOf(rows, { draw: true });
  const clearSha = new Map<string, string>();
  const stale = new Set<string>();
  // Newest first: the first counting clear per URL is its newest.
  for (const r of rows) {
    if (draw.clear.has(`${r.src} ${r.sha256}`) && !clearSha.has(r.src))
      clearSha.set(r.src, r.sha256);
    if (r.verdict === "clear" && r.staleAt) stale.add(r.src);
  }
  return { draw, clearSha, stale };
}

const catalogPhoto = (catalog: Catalog, slug: string) =>
  catalog.parks.find((p) => p.slug === slug)?.photo;

/**
 * A flagged photo stays out at any size: a person in the email's copy is
 * in the full-size file too (and the other way round).
 */
function photoFlagged(verdicts: Verdicts, photo: CatalogPhoto): boolean {
  return verdicts.draw.flagged.has(socialPhoto(photo).src);
}

/** Flagged only under the old any-person rule: due a look under this one. */
function photoRelook(verdicts: Verdicts, photo: CatalogPhoto): boolean {
  return !!verdicts.draw.relook?.has(socialPhoto(photo).src);
}

/**
 * A park's catalog photo as Instagram draws it (its full-size file), if
 * the look at those bytes said clear and nothing ever flagged it.
 */
function clearedFor(verdicts: Verdicts, slug: string): PhotoRef | null {
  const photo = catalogPhoto(CATALOG, slug);
  if (!photo || photoFlagged(verdicts, photo)) return null;
  const { src } = socialPhoto(photo);
  const sha = verdicts.clearSha.get(src);
  if (!sha) return null;
  return { src, sha256: sha, credit: photoCredit(photo) };
}

/**
 * Did the file behind a cleared photo change (BPRD replaced it)? Then its
 * clear look is marked stale, so it never draws again and the Sunday
 * plan offers the URL first for a fresh look, and James hears once. A
 * file that just didn't load is a hiccup: nothing is marked. `what`
 * names what found it ("Thursday's teaser for 2026-12-10").
 */
async function photoSwapped(
  ref: PhotoRef,
  hash: (src: string) => Promise<string | null>,
  park: string,
  what: string,
): Promise<boolean> {
  const now = await hash(ref.src).catch(() => null);
  if (!now || now === ref.sha256) return false;
  await db
    .update(socialPhotoChecks)
    .set({ staleAt: sql`now()` })
    .where(
      and(
        eq(socialPhotoChecks.src, ref.src),
        eq(socialPhotoChecks.sha256, ref.sha256),
      ),
    );
  alertLater({
    key: `social:photo-changed:${ref.src}`,
    subject: `${park}'s photo changed on its site`,
    text: `The file at ${ref.src} isn't the one the people check looked at (found by ${what}), so it won't be drawn until a new look clears it: the crayon card goes instead. The Sunday plan offers the new file first in photos_to_check.`,
    everyMinutes: 30 * 24 * 60,
  });
  return true;
}

/** A park's checked photo now (the teaser's and Story's), or null. */
/**
 * The park's cleared photo, if any; with `months` (the outing's), only
 * when its season tag fits every one of them (a snowy shot never leads a
 * July post): else none, and the crayon card goes instead.
 */
export async function checkedPhoto(
  slug: string,
  months?: readonly number[],
): Promise<PhotoRef | null> {
  const ref = clearedFor(await photoVerdicts(), slug);
  if (!ref || !months) return ref;
  const tag = (await photoSeasons([ref.src])).get(ref.src);
  return mediaInSeason(tag, months) ? ref : null;
}

/**
 * Why a park's photo can't be drawn now (checkedPhoto said no), in words
 * for the post's report; `fixable` when a look would fix it (never looked
 * at, an old flag, a changed file), so James is emailed only for those.
 * Null when it can be drawn.
 */
export async function photoWhyNot(
  slug: string,
  months: readonly number[],
): Promise<{ text: string; fixable: boolean } | null> {
  const photo = catalogPhoto(CATALOG, slug);
  if (!photo)
    return { text: "the park has no photo in our catalog", fixable: false };
  const verdicts = await photoVerdicts();
  const { src } = socialPhoto(photo);
  if (photoRelook(verdicts, photo))
    return {
      text: "its photo hasn't had the full-size look yet (only an old, stricter flag)",
      fixable: true,
    };
  if (photoFlagged(verdicts, photo))
    return { text: "its photo shows a recognizable person", fixable: false };
  if (verdicts.stale.has(src) && !verdicts.clearSha.has(src))
    return {
      text: "its photo changed on BPRD's site since its look",
      fixable: true,
    };
  if (!verdicts.clearSha.has(src))
    return {
      text: "its photo hasn't had the full-size look yet",
      fixable: true,
    };
  const tag = (await photoSeasons([src])).get(src);
  if (!mediaInSeason(tag, months))
    return {
      text: `its photo is tagged ${tag}, not right for this weekend`,
      fixable: false,
    };
  return null;
}

/** The last sent issue's Wheel Pick (the carousels give it room). */
async function lastFeatured(): Promise<string | null> {
  const [r] = await db
    .select({ body: newsIssues.sentBody })
    .from(newsIssues)
    .where(eq(newsIssues.status, "sent"))
    .orderBy(desc(newsIssues.issueDate))
    .limit(1);
  const body = IssueSchema.safeParse(r?.body);
  return body.success ? body.data.wheel_pick.park : null;
}

/**
 * Holiday-hours evidence: does the venue's own page (its host only, the
 * validator checked that) print the quote? Fetched live.
 */
export async function evidenceSeen(
  url: string,
  quote: string,
  fetcher: Fetcher = fetchPage,
): Promise<boolean> {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const page = await fetcher(url, [host]);
    return (
      page.status === 200 &&
      !page.blocked &&
      page.text.includes(normalizeText(quote))
    );
  } catch {
    return false;
  }
}

export async function socialCtx(
  weekOf: string,
  now: Date,
  opts: { evidence?: SocialCtx["evidence"] } = {},
): Promise<SocialCtx> {
  const [all, events, recent, cooling, seasonDraws, seasonPhrasesRefuse] =
    await Promise.all([
      parkInfos(),
      eventRows(),
      recentPosts(),
      instagramCooling(weekOf),
      getSeasonDrawsOn(),
      getSeasonPhrasesRefuse(),
    ]);
  const sat = slotFor("at_home", weekOf).date;
  const ideas = await recentIdeas(sat, sat);
  const profiles = await currentProfiles(now);
  return {
    now,
    catalog: CATALOG,
    parks: all,
    events,
    recent: recent.map((r): RecentPost => ({
      kind: r.kind as PostKind,
      slotDate: r.slotDate,
      modelText: (r.spec as PostSpec).modelText,
      opener: (r.spec as PostSpec).opener ?? null,
    })),
    profiles,
    cooling,
    dms: dmsOn(),
    recentIdeas: ideas,
    evidence: opts.evidence ?? ((u, q) => evidenceSeen(u, q)),
    seasonDraws,
    seasonPhrasesRefuse,
  };
}

// --- The plan (GET /api/social/plan) -------------------------------------------

/** The Monday the Sunday routine plans for: the coming week. */
export function planWeek(now: Date): string {
  const today = pacific(now).date;
  return addDays(mondayOf(today), pacific(now).weekday === 1 ? 0 : 7);
}

export async function socialPlan(now: Date, weekOf = planWeek(now)) {
  const ctx = await socialCtx(weekOf, now);
  const verdicts = await photoVerdicts();
  const wed = slotFor("unpack", weekOf);
  const sun = slotFor("unpack", weekOf, true);
  const sat = slotFor("at_home", weekOf);
  const tue = slotFor("events_week", weekOf);
  const friday = slotFor("story", weekOf).date;
  const breaks = CATALOG.breaks.filter(
    (b) => b.verified && b.from <= friday && b.to >= weekOf,
  );
  const windowFrom = new Date(
    sun.publishAt.getTime() + DATED_LEAD_HOURS * 3_600_000,
  );
  const windowTo = new Date(wed.publishAt.getTime() + 8 * 86_400_000);
  const events = [...ctx.events.values()]
    .filter((e) => listed(e, now))
    .flatMap((e) =>
      upcomingDates(e.data, now)
        .filter((d) => {
          const t = pacificAt(d.day, d.start ?? "00:00");
          return t >= windowFrom && t <= windowTo;
        })
        .map((d) => ({
          ref: `event:${e.slug}@${d.day}`,
          title: e.data.title,
          day: d.day,
          start: d.start ?? null,
          end: d.end ?? null,
          town: e.data.venue.town,
          ages: e.data.ages_text ?? null,
          what: e.data.what,
          url: e.data.url,
        })),
    )
    .sort((a, b) => a.day.localeCompare(b.day));
  // A few cleared files fetched again: a swapped one goes back in line.
  // Read again after: any stale mark made, even by a run that then
  // failed, reorders the batch.
  await rehashCleared(verdicts, ctx.parks, weekOf).catch(() => 0);
  const photos = photosToCheck(await photoVerdicts(), ctx.parks);
  // As the checker will print it: the calendar and the history.
  const planOpener = (kind: PostKind, day: string) =>
    openerFor(kind, day, {
      breaks: CATALOG.breaks,
      previous: previousOpener(ctx.recent, day),
    });
  // Every other week Monday has code's park pairings in place of
  // Wednesday's Unpack; the holiday Unpack (Sunday) may still take a
  // school-break week.
  const mashupWeek = mashupParity(weekOf);
  // Either way, only a whole-district break of 3 or more weekdays.
  const sundayOk = !!holidayBreak(CATALOG, weekOf);
  // Each post's month is its own slot's, not the Monday's.
  const months = planMonths(weekOf, { mashupWeek, sundayOk });
  const unpackMonths = months.unpack;
  const drawMonths = ctx.seasonDraws ? unpackMonths : undefined;
  return {
    week_of: weekOf,
    slots: {
      ...(mashupWeek
        ? {
            mashup: {
              day: slotFor("mashup", weekOf).date,
              publish_at: slotFor("mashup", weekOf).publishAt.toISOString(),
              note: "Park pairings week: code makes Monday's park pairings (a reel, or the carousel when the reel can't go) from Google Places and our parks and indoor places. Write no Unpack this week, unless unpack_sunday is offered and the school break makes it the better post (then there's no park pairings post this week).",
            },
          }
        : {
            unpack: { day: wed.date, publish_at: wed.publishAt.toISOString() },
          }),
      at_home: { day: sat.date, publish_at: sat.publishAt.toISOString() },
      events_week: {
        day: tue.date,
        publish_at: tue.publishAt.toISOString(),
        note: "Made by code from the events listing that morning. Nothing to write.",
      },
      ...(sundayOk
        ? {
            unpack_sunday: {
              day: sun.date,
              publish_at: sun.publishAt.toISOString(),
              note: 'School-break week: the carousel may go Sunday 7:45 pm instead (slot: "sun", break_id).',
            },
          }
        : {}),
    },
    breaks: breaks.map((b) => ({
      id: b.id,
      label: b.label,
      district: b.district ?? null,
      from: b.from,
      to: b.to,
    })),
    holiday: holidayIn(weekOf, 7),
    // Code's warm first words for each caption (greeting.ts): a holiday or
    // school-break week's greeting, null on an ordinary week. Don't greet
    // again in your words.
    openers: {
      ...(mashupWeek ? {} : { unpack: planOpener("unpack", wed.date) }),
      ...(sundayOk ? { unpack_sunday: planOpener("unpack", sun.date) } : {}),
      at_home: planOpener("at_home", sat.date),
    },
    venues: CATALOG.venues
      .filter((v) => v.verified && venueHolds(v, unpackMonths))
      .map((v) => ({
        ref: `venue:${v.id}`,
        name: v.name,
        town: v.town,
        what: v.what,
        open_days: v.open_days,
        ages: v.ages_label,
        cost: v.cost,
        hours_url: v.hours_url,
      })),
    events,
    parks: listableParks(ctx.parks, ctx.catalog, ctx.cooling).map((p) => ({
      ref: `park:${p.slug}`,
      name: p.name,
      town: p.city,
      // Season draws on: only what's worth it in every Unpack month.
      features: p.features.filter((f) =>
        featureDraw(f, drawMonths, ctx.profiles.get(p.slug)?.traits),
      ),
      signature: oneLinerIn(ctx.profiles.get(p.slug), unpackMonths, drawMonths),
      traits: postTraitsIn(
        ctx.profiles.get(p.slug),
        unpackMonths,
        drawMonths,
      ).map((t) => ({
        text: t.text,
        keys: t.keys,
        kind: t.kind,
      })),
    })),
    at_home: {
      day: sat.date,
      themes: themesFor(sat.date, CATALOG.season_themes),
      recent_ideas: (ctx.recentIdeas ?? []).map((i) => i.title),
      icons: IDEA_ICONS,
    },
    season_themes: CATALOG.season_themes,
    photos_to_check: photos.batch.map((p) => ({
      ...p,
      graded: `${SITE_URL}/api/social/photo-graded?src=${encodeURIComponent(p.src)}`,
    })),
    photos_unchecked: photos.left,
    recent: ctx.recent.map((r) => ({
      kind: r.kind,
      day: r.slotDate,
      words: r.modelText,
    })),
    rules: {
      hashtags: HASHTAGS,
      icons: ITEM_ICONS,
      // Code writes it per post: "Comment PARK" only on Unpack with DMs on.
      cta: dmsOn()
        ? `Unpack: ${COPY.comment} Every other post: ${COPY.bio}`
        : COPY.bio,
      headline_words:
        "4 to 8 (the carousels). A number in the headline must equal the items left after cuts.",
      voice: `Warm, plain, specific: one Bend parent to another, like our Thursday email. Short sentences (${SENTENCE_MAX_WORDS} words at most each), everyday words, a small kind scene (the weather, the season, the morning), then the useful bits. Code opens holiday and school-break captions with a greeting (openers); never greet a holiday yourself. One exclamation point at most per post. No cliches: must-see, will love it, magical, make memories, adventure awaits, nestled, boasts, amenities, don't miss, tag a friend, hidden gem, perfect for, something for everyone.`,
      intro:
        "The Unpack and at home carousels take an intro: 1 or 2 short sentences above the list, setting the week or the morning. A town is the only name. No price, free, hours, holiday or indoor/heated claims; any number is the item count after cuts (or the idea count). An Unpack intro makes no place claims (the items do); an at home intro follows the hazard and household rules for the youngest idea.",
      what_lines:
        "A carousel item's what line may only use words from its own source (the venue's or event's what, or the park's features).",
      restrooms: restroomRule(months.posts),
      first_person:
        'No I, me or my. "We", "our" and "us" only as Bend Play Passport in these frames: we\'re featuring, this week we\'re featuring, we picked, our pick, this week\'s pick, we send, our free Thursday email, we hope (a wish: "we hope the sun holds for Saturday"). Every other we, our or us is refused.',
      dated: `Dated items start ${DATED_LEAD_HOURS}+ hours after the post goes out.`,
      school_out:
        "Saying school is out needs break_id from breaks, covering the post's days and the towns you name.",
      holiday_hours:
        "In a holiday week, a venue item needs holiday_evidence: a quote from the venue's own site that names the holiday or its date and prints the hours. Otherwise it is cut.",
      at_home: `Saturday's at home carousel: 3 to 5 ideas, ${ideaLimitsText()}: what the kid ends up with or the moment it pays off, never another step or a bare 'Have fun!'. theme: one id from at_home.themes; every idea fits it. No brands or products, nothing to buy, print or watch, no links. Never knives, blades, glue guns, stove, oven, baking, boiling, microwave, anything hot, candles, fire, irons, cleaners or chemicals, batteries, magnets, plastic bags, ladders, or prep overnight. Scissors only from age 4; small parts (beads, buttons, coins, rice, beans, pasta, popcorn, nuts, grapes, pom-poms, googly eyes, pebbles, marshmallows) and string or ribbon only from age 3; balloons only from age 8. An idea whose title is like one in at_home.recent_ideas (12 weeks) is refused. Code adds a water-safety line for water ideas under 6.`,
      photos:
        "Look at each photo in photos_to_check (vision) and POST /api/social/photo-checks: clear unless someone in it could be recognized (a face you can make out, or a person as a subject of the photo); small, far-off or turned-away figures are fine. They're the park photos Thursday's teaser and Friday's Story may draw (the newsletter's Wheel Pick, chosen Thursday), so check them all, a batch a week: the full-size file at src, its whole bytes hashed.",
    },
  };
}

// --- Drafts (POST /api/social/drafts) -------------------------------------------

export type DraftOutcome = PostReport & {
  stored: boolean;
  id?: number;
  previews?: string[];
  error?: string;
};

function previewUrls(id: number, n: number): string[] {
  const k = previewKey(id);
  return Array.from(
    { length: n },
    (_, i) => `${SITE_URL}/social/${id}/${i + 1}.png?k=${k}`,
  );
}

/** Flagged-post emails a day at most (then one note that more were flagged). */
export const LAYOUT_ALERTS_PER_DAY = 3;

/**
 * A post code made (the teaser, the Story, the roundup, the pairings)
 * whose drawn slides the layout check flagged. Code can't rewrite its
 * own copy, so it isn't held (a false alarm would cost a whole post):
 * it goes out as drawn, the problems ride in its report, and James gets
 * one email with the slides to look at.
 */

export async function layoutFlagged(
  post: { id: number; kind: string; slotDate: string },
  slides: number,
  problems: readonly LayoutProblem[],
) {
  if (!problems.length) return;
  // One email a post and set of (slide, problem) pairs: a redraw of the
  // same post (an event dropped from the roundup or the pairings) with new
  // problems is new slides James hasn't seen, so it emails again; the
  // same problems at a slightly different size don't.
  const pairs = [...new Set(problems.map((p) => `${p.slide}${p.kind}`))]
    .sort()
    .join("-");
  // Priority skips the hourly budget, so cap these at a few a day.
  const [sent] = await db
    .execute<{ n: number }>(
      sql`select count(*)::int as n from ${alertLog}
        where key like 'social:layout:%' and key not like 'social:layout:day:%'
          and key <> 'social:layout:broken'
          and sent_at > now() - interval '24 hours'`,
    )
    .catch(() => [{ n: 0 }]);
  if (Number(sent?.n) >= LAYOUT_ALERTS_PER_DAY) {
    alertLater({
      key: `social:layout:day:${pacific(new Date()).date}`,
      subject: "Instagram: more posts the layout check flagged today",
      text: `The layout check flagged more than ${LAYOUT_ALERTS_PER_DAY} posts code made today (the latest: ${post.kind} for ${post.slotDate}). They go out as drawn; each one's report on /admin lists the problems. So many at once usually means the check or a layout broke.`,
      everyMinutes: 24 * 60,
    });
    return;
  }
  alertLater({
    key: `social:layout:${post.id}:${pairs}`,
    subject: `Instagram ${post.kind} for ${post.slotDate}: the layout check flagged it`,
    text: [
      "Code made this post, so it goes out as drawn. The layout check saw:",
      ...problemLines(problems),
      "",
      "Look at the slides:",
      ...previewUrls(post.id, slides),
      "",
      "If they look wrong, stop the post on /admin before it goes out. If they look fine, the check needs loosening (LIMITS in src/lib/social/layout-check.ts).",
    ].join("\n"),
    everyMinutes: 30 * 24 * 60,
    // Never held back by the hourly budget: the post goes out regardless,
    // so this is James's only look (a budget-held alert frees its key but
    // is never sent again). The day cap above bounds it instead.
    priority: true,
  });
}

/** The layout check's problems (or its own failure) as report warnings. */
export const layoutWarnings = (d: {
  problems: readonly LayoutProblem[];
  checkError?: string;
}) => [
  ...problemLines(d.problems).map((l) => `Layout check: ${l}`),
  ...(d.checkError ? [d.checkError] : []),
];

/**
 * Validate each post on its own; store the good ones (rendered and in
 * Blob first), replacing a queued post in the same slot. A photo that
 * doesn't load with the hash the vision check saw is dropped before
 * anything is drawn (the post becomes the crayon card, with no credit).
 * Every post is drawn and its layout checked, also with `store: false`
 * (POST /api/social/check), so a draft that passes the check passes the
 * hand-in: slides with a big empty band or words off the card are
 * refused, with what to change.
 */
export async function handleDrafts(
  draft: WeekDraft,
  now: Date,
  { store }: { store: boolean },
): Promise<DraftOutcome[]> {
  const ctx = await socialCtx(draft.week_of, now);
  const out: DraftOutcome[] = [];
  for (const post of draft.posts) {
    const r = await validatePost(post, draft.week_of, ctx);
    // The season phrase check's findings, for Monday's email: a check and
    // a hand-in alike, so it shows how often a flag survives to hand-in.
    await recordPhraseFindings(r.type, r.slotDate, r.seasonPhrases, {
      handedIn: store,
    });
    if (!r.ok || !r.spec) {
      out.push({ ...r, stored: false });
      continue;
    }
    let files: Rendered[];
    try {
      // The writer's carousels draw no photos (code's teaser and Story do).
      const drawn = await (await render()).renderChecked(r.spec);
      if (drawn.problems.length) {
        r.errors.push(...layoutErrors(r.spec.slides, drawn.problems));
        out.push({ ...r, ok: false, stored: false });
        continue;
      }
      files = drawn.files;
      // A check that broke never holds a hand-in: it's noted instead.
      if (drawn.checkError) r.warnings.push(drawn.checkError);
    } catch (e) {
      console.error("[social] draft render failed", (e as Error)?.message);
      out.push({ ...r, stored: false, error: "Rendering failed; try again." });
      continue;
    }
    if (!store) {
      out.push({ ...r, stored: false });
      continue;
    }
    try {
      const media = await (await render()).storeMedia(files);
      const id = await upsertPost({
        kind: r.type,
        slotDate: r.slotDate,
        publishAt: new Date(r.publishAt),
        origin: "writer",
        body: post,
        spec: r.spec,
        media,
        report: { errors: r.errors, warnings: r.warnings, cut: r.cut },
      });
      if (id == null)
        out.push({
          ...r,
          stored: false,
          error: "That slot is already being published (or done).",
        });
      else
        out.push({
          ...r,
          stored: true,
          id,
          previews: previewUrls(id, r.spec.slides.length),
        });
    } catch (e) {
      console.error("[social] draft store failed", (e as Error)?.message);
      out.push({ ...r, stored: false, error: "Storing failed; try again." });
    }
  }
  return out;
}

/**
 * Catalog park photos no one has looked at yet, as Instagram draws them
 * (the full-size file): the teaser and Story draw the Wheel Pick's, and
 * it's picked Thursday, so the Sunday routine checks them all ahead, a
 * bounded batch a week. Parks that can be a Wheel Pick go first; a photo
 * flagged at any size is left out (it stays out anyway), unless only the
 * old any-person rule flagged it.
 */
function photosToCheck(
  verdicts: Verdicts,
  parks: ReadonlyMap<string, ParkInfo>,
): {
  batch: { park: string; src: string; sourceUrl: string }[];
  left: number;
} {
  const pickable = (slug: string) => canBePicked(slug, parks);
  const todo = CATALOG.parks
    .flatMap((p) =>
      p.photo &&
      (photoRelook(verdicts, p.photo) ||
        (!photoFlagged(verdicts, p.photo) &&
          !verdicts.clearSha.has(socialPhoto(p.photo).src)))
        ? [
            {
              park: p.slug,
              src: socialPhoto(p.photo).src,
              sourceUrl: p.photo.sourceUrl,
            },
          ]
        : [],
    )
    // A file that changed on its site first (it was clear before), then
    // one with only an old, stricter flag (it may be a Wheel Pick's photo
    // the crayon card stood in for), then the parks that can be a Wheel
    // Pick.
    .sort(
      (a, b) =>
        Number(verdicts.stale.has(b.src)) - Number(verdicts.stale.has(a.src)) ||
        Number(verdicts.draw.relook?.has(b.src) ?? false) -
          Number(verdicts.draw.relook?.has(a.src) ?? false) ||
        Number(pickable(b.park)) - Number(pickable(a.park)),
    );
  return { batch: todo.slice(0, PHOTO_CHECKS_PER_PLAN), left: todo.length };
}

/** Could this park be a Wheel Pick (open on the map, playable, pickable)? */
function canBePicked(
  slug: string,
  parks: ReadonlyMap<string, ParkInfo>,
): boolean {
  const p = parks.get(slug);
  const hint = CATALOG.parks.find((h) => h.slug === slug);
  return (
    !!p?.approved &&
    p.status === "active" &&
    p.play !== "none" &&
    !hint?.no_pick &&
    !isClosedPark(slug)
  );
}

/**
 * Sunday: fetch a few cleared photos again and compare their bytes, so a
 * file BPRD swapped is caught (marked stale, offered first) before a
 * Wheel Pick lands on it. Bounded (PHOTO_REHASH_PER_PLAN, in parallel),
 * rotating through the cleared photos week by week so each is seen in
 * turn. Returns how many changed.
 */
async function rehashCleared(
  verdicts: Verdicts,
  parks: ReadonlyMap<string, ParkInfo>,
  weekOf: string,
): Promise<number> {
  const cleared = CATALOG.parks
    .flatMap((p) => {
      if (!p.photo || !canBePicked(p.slug, parks)) return [];
      const src = socialPhoto(p.photo).src;
      const sha = verdicts.clearSha.get(src);
      return sha && !photoFlagged(verdicts, p.photo)
        ? [{ park: p.slug, ref: { src, sha256: sha, credit: null } }]
        : [];
    })
    .sort((a, b) => a.ref.src.localeCompare(b.ref.src));
  if (!cleared.length) return 0;
  const week = Math.floor(Date.parse(`${weekOf}T00:00:00Z`) / (7 * 86_400_000));
  const n = Math.min(PHOTO_REHASH_PER_PLAN, cleared.length);
  const start = (week * PHOTO_REHASH_PER_PLAN) % cleared.length;
  const turn = Array.from(
    { length: n },
    (_, i) => cleared[(start + i) % cleared.length],
  );
  const R = await render();
  // One failing fetch never hides the others' findings.
  const swapped = await Promise.allSettled(
    turn.map((c) =>
      photoSwapped(
        c.ref,
        R.photoHash,
        parks.get(c.park)?.name ?? c.park,
        `the Sunday plan for ${weekOf}`,
      ),
    ),
  );
  return swapped.filter((s) => s.status === "fulfilled" && s.value).length;
}

/** Insert, or replace the queued post in the same slot. Null if the slot is taken. */
export async function upsertPost(p: {
  kind: PostKind;
  slotDate: string;
  publishAt: Date;
  origin: "writer" | "code";
  body: unknown;
  spec: PostSpec;
  media: MediaFile[];
  report: unknown;
  status?: "queued" | "skipped";
  reason?: string;
}): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [old] = await tx
      .select({ id: socialPosts.id, status: socialPosts.status })
      .from(socialPosts)
      .where(
        and(
          eq(socialPosts.kind, p.kind),
          eq(socialPosts.slotDate, p.slotDate),
          sql`${socialPosts.status} <> 'replaced'`,
        ),
      )
      .for("update");
    if (old && old.status !== "queued") return null;
    if (old)
      await tx
        .update(socialPosts)
        .set({ status: "replaced", updatedAt: sql`now()` })
        .where(eq(socialPosts.id, old.id));
    // The id first, so the Facebook caption can carry the post's own page
    // (Unpack, at home: lib/social/links.ts) from the moment it's stored.
    const [{ id }] = await tx.execute<{ id: number }>(
      sql`select nextval(pg_get_serial_sequence('social_posts', 'id'))::int as id`,
    );
    const spec = withPostLink(p.spec, id, p.slotDate);
    const [row] = await tx
      .insert(socialPosts)
      .values({
        id,
        kind: p.kind,
        slotDate: p.slotDate,
        publishAt: p.publishAt,
        origin: p.origin,
        status: p.status ?? "queued",
        reason: p.reason ?? null,
        body: p.body,
        spec,
        media: p.media,
        caption: spec.caption,
        report: p.report,
      })
      .returning({ id: socialPosts.id });
    return row.id;
  });
}

/**
 * The routine saw someone recognizable in a stored post's rendered slides: the photo
 * is flagged for good (a "people" verdict on its bytes) and the post is
 * redrawn as the crayon card, with the credit taken out of the caption.
 * Only a queued post can change.
 */
export async function downgradeToCrayon(
  id: number,
  note: string | undefined,
): Promise<{ ok: boolean; error?: string; previews?: string[] }> {
  const post = await postById(id);
  if (!post) return { ok: false, error: "No such post." };
  if (post.status !== "queued")
    return { ok: false, error: `It's ${post.status}, not queued.` };
  const spec = post.spec as PostSpec;
  const refs = spec.slides.flatMap((s) =>
    "photo" in s && s.photo ? [s.photo] : [],
  );
  for (const ref of refs)
    await db
      .insert(socialPhotoChecks)
      .values({
        src: ref.src,
        sha256: ref.sha256,
        verdict: "people",
        note: (note ?? "person seen in the rendered slide").slice(0, 200),
      })
      .onConflictDoUpdate({
        target: [socialPhotoChecks.src, socialPhotoChecks.sha256],
        set: { verdict: "people", checkedAt: sql`now()` },
      });
  if (!refs.length)
    return { ok: true, previews: previewUrls(id, spec.slides.length) };
  const credits = new Set(refs.map((r) => r.credit).filter(Boolean));
  const next: PostSpec = {
    ...spec,
    slides: spec.slides.map((s) =>
      "photo" in s ? ({ ...s, photo: null } as typeof s) : s,
    ),
    caption: drop(spec.caption, credits),
    fbCaption: drop(spec.fbCaption, credits),
  };
  const { slideAlt } = await import("./compose");
  next.alts = next.kind === "story" ? [] : next.slides.map(slideAlt);
  const R = await render();
  // A privacy redraw never waits on the layout check: it's unchecked.
  const media = await R.storeMedia(await R.renderPost(next, []));
  const done = await db
    .update(socialPosts)
    .set({
      spec: next,
      media,
      caption: next.caption,
      reason:
        "Redrawn as the crayon card: someone recognizable was seen in the slide.",
      // Kept for good (publishing clears `reason`): a downgraded post never
      // shows on /social, even as its crayon card (lib/social/links.ts).
      report: sql`coalesce(${socialPosts.report}, '{}'::jsonb) || jsonb_build_object('downgraded', ${(note ?? "person seen").slice(0, 200)}::text)`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(socialPosts.id, id), eq(socialPosts.status, "queued")))
    .returning({ id: socialPosts.id });
  if (!done.length) return { ok: false, error: "It left the queue meanwhile." };
  expireSocial();
  return { ok: true, previews: previewUrls(id, next.slides.length) };
}

function drop(text: string | null, lines: Set<string | null>): string | null {
  if (text == null) return null;
  return text
    .split("\n")
    .filter((l) => !lines.has(l))
    .join("\n");
}

// --- The vision check's verdicts ------------------------------------------------

/**
 * Store verdicts for catalog park photos (the only photos we use), as
 * Instagram draws them (the full-size file). A photo that any look under
 * the current rule (links.ts PHOTO_RULE_FROM) marked people or unsure, at
 * either size, is never upgraded to clear.
 */
export async function savePhotoChecks(
  checks: {
    src: string;
    sha256: string;
    verdict: string;
    note?: string;
    receipt?: string;
    season?: MediaSeasonName | readonly number[];
  }[],
  /**
   * The routine says how it looked (model.ts PhotoCheckInput): only the
   * look at the graded full-size photo (PHOTO_LOOK) stamps DRAW_METHOD,
   * the one clear that draws a new post.
   */
  look?: PhotoLook,
): Promise<{
  saved: number;
  refused: { src: string; why: string }[];
  /** Saved, but a clear that won't draw: no valid graded receipt. */
  not_drawing: { src: string; why: string }[];
}> {
  const photos = new Map(
    CATALOG.parks.flatMap((p) =>
      p.photo ? [[socialPhoto(p.photo).src, p.photo] as const] : [],
    ),
  );
  const verdicts = await photoVerdicts();
  const refused: { src: string; why: string }[] = [];
  const notDrawing: { src: string; why: string }[] = [];
  let saved = 0;
  for (const c of checks) {
    const photo = photos.get(c.src);
    if (!photo) {
      refused.push({
        src: c.src,
        why: "not a catalog park photo as Instagram draws it (its full-size file)",
      });
      continue;
    }
    // An older routine's look still records a flag, never a clear.
    if (c.verdict === "clear" && look !== PHOTO_LOOK) {
      refused.push({
        src: c.src,
        why: `a clear needs the look "${PHOTO_LOOK}" (the graded photo too)`,
      });
      continue;
    }
    if (
      c.verdict === "clear" &&
      photoFlagged(verdicts, photo) &&
      !photoRelook(verdicts, photo)
    ) {
      refused.push({
        src: c.src,
        why: "an earlier look saw someone who could be recognized (or wasn't sure): it stays out",
      });
      continue;
    }
    // Draws only with proof the graded copy of these bytes was served.
    const method =
      look === PHOTO_LOOK && receiptHolds(c.receipt, c.src, c.sha256)
        ? DRAW_METHOD
        : null;
    if (c.verdict === "clear" && !method)
      notDrawing.push({
        src: c.src,
        why: "no valid receipt from its graded link (X-Graded-Receipt), so it won't be drawn; it comes back in photos_to_check",
      });
    await db
      .insert(socialPhotoChecks)
      .values({
        src: c.src,
        sha256: c.sha256,
        verdict: c.verdict,
        note: c.note ?? null,
        method,
      })
      .onConflictDoUpdate({
        target: [socialPhotoChecks.src, socialPhotoChecks.sha256],
        // Same bytes looked at again: only ever toward "no", except a flag
        // from the old rule, which this look replaces.
        set: {
          verdict: sql`case when ${socialPhotoChecks.verdict} = 'clear' or ${socialPhotoChecks.checkedAt} < ${PHOTO_RULE_FROM.toISOString()}::timestamptz then excluded.verdict else ${socialPhotoChecks.verdict} end`,
          note: c.note ?? null,
          checkedAt: sql`now()`,
          // Those bytes loaded for this look; a full look upgrades the method.
          staleAt: null,
          // A flag replaced by a clear draws only with this look's receipt.
          method: sql`case when ${socialPhotoChecks.verdict} <> 'clear' then excluded.method else coalesce(excluded.method, ${socialPhotoChecks.method}) end`,
        },
      });
    // Its season (social_photo_checks.season, migration 0047, which must
    // be applied before this code: the insert above names every column).
    // A look that says no season means any time, so a re-look clears an
    // old tag.
    const season = c.season === undefined ? null : mediaSeasonText(c.season);
    if (season !== undefined)
      await db
        .update(socialPhotoChecks)
        .set({ season })
        .where(
          and(
            eq(socialPhotoChecks.src, c.src),
            eq(socialPhotoChecks.sha256, c.sha256),
          ),
        )
        .catch((e) =>
          console.error("[social] photo season not saved", (e as Error)?.name),
        );
    if (c.verdict !== "clear")
      for (const u of photoUrls(c.src)) verdicts.draw.flagged.add(u);
    saved++;
  }
  // A new verdict can take a published post off /social.
  if (saved) expireSocial();
  return { saved, refused, not_drawing: notDrawing };
}

// --- Thursday's teaser and Friday's Story (code only) ---------------------------

async function sentIssue(date: string): Promise<Issue | null> {
  const [r] = await db
    .select({ body: newsIssues.sentBody, status: newsIssues.status })
    .from(newsIssues)
    .where(eq(newsIssues.issueDate, date));
  if (!r || r.status !== "sent") return null;
  const b = IssueSchema.safeParse(r.body);
  return b.success ? b.data : null;
}

/**
 * A code-made post's warm first line (greeting.ts), never the one the
 * post just before it opened with.
 */
export async function openerNow(
  kind: PostKind,
  day: string,
): Promise<string | null> {
  const recent = await recentPosts();
  return openerFor(kind, day, {
    breaks: CATALOG.breaks,
    previous: previousOpener(
      recent.map((r) => ({
        slotDate: r.slotDate,
        opener: (r.spec as PostSpec).opener ?? null,
      })),
      day,
    ),
  });
}

async function slotTaken(kind: PostKind, day: string): Promise<boolean> {
  const [r] = await db
    .select({ id: socialPosts.id })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, kind),
        eq(socialPosts.slotDate, day),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  return !!r;
}

/**
 * Make Thursday's teaser or Friday's Story from the week's sent issue,
 * once: the week's one park feature. It draws the Wheel Pick's photo when
 * the people check said clear on the exact bytes that load now, else the
 * crayon park card. No sent issue by the time the slot is 2 hours late:
 * the slot is recorded as skipped and James hears.
 */
export async function ensureCodePost(
  kind: "teaser" | "story",
  now: Date,
): Promise<string> {
  const weekOf = mondayOf(pacific(now).date);
  const { date, publishAt } = slotFor(kind, weekOf);
  if (pacific(now).date !== date) return "not its day";
  if (await slotTaken(kind, date)) return "already made";
  const thursday = slotFor("teaser", weekOf).date;
  const issue = await sentIssue(thursday);
  const late = now.getTime() > publishAt.getTime() + LATE_LIMIT_MIN * 60_000;
  const skip = async (reason: string) => {
    await upsertPost({
      kind,
      slotDate: date,
      publishAt,
      origin: "code",
      body: { issue: thursday },
      spec: emptySpec(kind),
      media: [],
      report: null,
      status: "skipped",
      reason,
    });
    alertLater({
      key: `social:skip:${kind}:${date}`,
      subject: `Instagram ${kind} skipped`,
      text: `The ${kind} for ${date} was skipped: ${reason}`,
      everyMinutes: 24 * 60,
    });
    return reason;
  };
  if (!issue)
    return late
      ? skip("No issue went out this week.")
      : "waiting for the issue";
  const all = await parkInfos();
  const park = all.get(issue.wheel_pick.park);
  if (
    !park ||
    !park.approved ||
    park.status !== "active" ||
    isClosedPark(park.slug)
  )
    return skip(
      `The featured park ${issue.wheel_pick.park} isn't open on the map.`,
    );
  const operator = parkTag(park.slug);
  const opener = kind === "teaser" ? await openerNow("teaser", date) : null;
  let tags: Tag[] = operator ? [operator] : [];
  const compose = (photo: PhotoRef | null) =>
    kind === "teaser"
      ? composeTeaser(issue, park, dmsOn(), tags, opener, photo)
      : composeStory(issue, park, storyDmsOn(), photo);
  // Only a photo that looks right for the weekend it's about.
  const photo = await checkedPhoto(park.slug, outingMonths(date));
  // No usable photo: the report says why.
  const whyNot = photo
    ? null
    : await photoWhyNot(park.slug, outingMonths(date)).catch(() => null);
  let spec = compose(photo);
  if (mentionProblems(spec.caption, postHandles(spec)).length) {
    tags = [];
    spec = compose(photo);
  }
  // The issue's words were checked when it was sent; the competitor,
  // emoji and safety rules run again on the headline.
  const problems = textProblems(spec.modelText, {
    month: Number(date.slice(5, 7)),
    label: kind,
  }).filter((p) => !/first person/.test(p));
  if ((spec.caption ?? "").length > 2200)
    problems.push("caption over 2,200 characters");
  if (problems.length) return skip(problems.join(" "));
  const R = await render();
  let photos = await R.photosFor(spec);
  const warnings: string[] = [];
  if (whyNot) warnings.push(`The crayon card is used: ${whyNot.text}.`);
  if (
    photo &&
    spec.slides.some((s, i) => "photo" in s && s.photo && !photos[i])
  ) {
    // Not the bytes the check saw (or it didn't load): the crayon card,
    // and no credit.
    spec = compose(null);
    photos = [];
    warnings.push(
      (await photoSwapped(
        photo,
        R.photoHash,
        park.name,
        `${kind === "teaser" ? "Thursday's teaser" : "Friday's Story"} for ${date}`,
      ))
        ? "The park's photo changed on its site since the people check: the crayon card is used, and the Sunday plan offers the new file first."
        : "The checked photo didn't load with the bytes the vision check saw: the crayon card is used.",
    );
  }
  // The Story shows a small photo only as a print at least half its width.
  const storySlide = spec.slides[0];
  if (
    kind === "story" &&
    storySlide?.t === "story" &&
    photos[0] &&
    !storyShowsPhoto(photos[0], storyPickBoxes(storySlide)[0])
  ) {
    spec = compose(null);
    photos = [];
    warnings.push(
      "The park's photo is too small for the Story (under half its width as a print): the crayon card is used.",
    );
  }
  const drawn = await R.renderChecked(spec, photos);
  const media = await R.storeMedia(drawn.files);
  warnings.push(...layoutWarnings(drawn));
  const id = await upsertPost({
    kind,
    slotDate: date,
    publishAt,
    origin: "code",
    body: { issue: thursday },
    spec,
    media,
    report: { errors: [], warnings, cut: [] },
  });
  if (id != null)
    await layoutFlagged(
      { id, kind, slotDate: date },
      spec.slides.length,
      drawn.problems,
    );
  // A look would have fixed it: James hears once a week (keyed on the
  // issue, so the teaser and the Story share one email).
  if (id != null && whyNot?.fixable && !photos.some(Boolean))
    alertLater({
      key: `social:no-photo:${park.slug}:${thursday}`,
      subject: `${park.name}'s Instagram posts use the crayon card`,
      text: `${park.name} is this week's Wheel Pick, but ${whyNot.text}, so the ${kind} for ${date} draws the crayon card. It's due a look in Sunday's photo check (photos_to_check).`,
      everyMinutes: 7 * 24 * 60,
    });
  return photos.some(Boolean) ? "made (with the park's photo)" : "made";
}

/**
 * Tuesday's "Family events this week", made by code from kid_events on
 * its morning (from 60 minutes before its slot, so the listing is that
 * morning's): 4 to 8 confirmed kids' events with printed times, picked
 * by lib/events/curate.ts (Bend first, English first, few library
 * regulars), in date order. Fewer than 4: the
 * slot is skipped and James hears. `rebuild` redraws a queued roundup
 * whose events changed (a canceled date drops out; below 4, it's skipped).
 */
export async function ensureEventsWeek(
  now: Date,
  { rebuild = false }: { rebuild?: boolean } = {},
): Promise<string> {
  const weekOf = mondayOf(pacific(now).date);
  const { date, publishAt } = slotFor("events_week", weekOf);
  if (pacific(now).date !== date) return "not its day";
  if (!rebuild && (await slotTaken("events_week", date))) return "already made";
  if (now.getTime() < publishAt.getTime() - EVENTS_MAKE_LEAD_MIN * 60_000)
    return "not yet";
  const skip = async (reason: string) => {
    await upsertPost({
      kind: "events_week",
      slotDate: date,
      publishAt,
      origin: "code",
      body: { events: [] },
      spec: emptySpec("events_week"),
      media: [],
      report: null,
      status: "skipped",
      reason,
    });
    alertLater({
      key: `social:skip:events_week:${date}`,
      subject: "Instagram events roundup skipped",
      text: `The family events roundup for ${date} was skipped: ${reason}`,
      everyMinutes: 24 * 60,
    });
    return reason;
  };
  if (now.getTime() > publishAt.getTime() + LATE_LIMIT_MIN * 60_000)
    return skip("Over 2 hours late.");
  const window = roundupWindow(date, publishAt);
  const rows = await eventRows();
  const pick = pickWeekEvents(rows.values(), window, now);
  if (pick.skip) return skip(pick.skip);
  const opener = await openerNow("events_week", date);
  // The hosts' verified handles ride along; a tag that fails a check is
  // dropped (the roundup goes out without it), never the post.
  let fit = fitRoundup(
    withHostTags(pick.events, rows),
    window,
    dmsOn(),
    undefined,
    opener,
  );
  if (
    !("skip" in fit) &&
    mentionProblems(fit.spec.caption, postHandles(fit.spec)).length
  )
    fit = fitRoundup(pick.events, window, dmsOn(), undefined, opener);
  if ("skip" in fit) return skip(fit.skip);
  const { spec } = fit;
  const R = await render();
  const drawn = await R.renderChecked(spec, []);
  const media = await R.storeMedia(drawn.files);
  const id = await upsertPost({
    kind: "events_week",
    slotDate: date,
    publishAt,
    origin: "code",
    body: { events: fit.events.map((e) => `${e.slug}@${e.day}`) },
    spec,
    media,
    report: {
      errors: [],
      warnings: layoutWarnings(drawn),
      cut: [...pick.left, ...fit.cut],
    },
  });
  if (id != null)
    await layoutFlagged(
      { id, kind: "events_week", slotDate: date },
      spec.slides.length,
      drawn.problems,
    );
  return id == null ? "slot already going out" : rebuild ? "remade" : "made";
}

/**
 * The park pairings already made (live), for the rotation and the cycles:
 * carousels, and pairing reels (a reel that went out in its carousel's
 * place counts, and its carousel is skipped). One per day: a queued
 * carousel and the reel made from it are the same set.
 */
export async function mashupHistory(
  exceptSlot: string,
): Promise<MashupHistory[]> {
  const rows = await db
    .select({
      kind: socialPosts.kind,
      slotDate: socialPosts.slotDate,
      spec: socialPosts.spec,
    })
    .from(socialPosts)
    .where(
      and(
        inArray(socialPosts.kind, ["mashup", "reel"]),
        // A reel whose publish never answered may be up (its carousel was
        // skipped for it): it counts, so its places don't come back.
        or(
          inArray(socialPosts.status, LIVE),
          and(
            eq(socialPosts.kind, "reel"),
            eq(socialPosts.status, "failed"),
            sql`${socialPosts.report} ->> 'unconfirmed' = 'true'`,
          ),
        ),
      ),
    );
  const bySlot = new Map<string, MashupHistory>();
  for (const r of rows) {
    if (r.slotDate === exceptSlot) continue;
    let h: MashupHistory | null = null;
    if (r.kind === "mashup") {
      const m = (r.spec as PostSpec).facts?.mashup;
      if (m && (MASHUP_THEMES as readonly string[]).includes(m.theme))
        h = {
          slotDate: r.slotDate,
          theme: m.theme as MashupTheme,
          cycle: m.cycle,
          placeIds: m.pairs.map((p) => p.placeId),
        };
    } else {
      const p = pairingSpecOf(r);
      if (p?.pairing)
        h = {
          slotDate: r.slotDate,
          theme: p.pairing.theme,
          cycle: p.pairing.cycle,
          placeIds: pairingRows(p).map((x) => x.placeId),
        };
    }
    if (h && !bySlot.has(h.slotDate)) bySlot.set(h.slotDate, h);
  }
  return [...bySlot.values()];
}

/**
 * The weekend's weather in Bend from the National Weather Service (the
 * forecast the newsletter uses): bad at 50% rain or snow, or a high of
 * 35°F or less, on Saturday or Sunday. No forecast: not bad.
 */
async function weekendWeatherNow(
  day: string,
  fetchImpl?: typeof fetch,
): Promise<Weather> {
  try {
    const byTown = await fetchForecast(fetchImpl);
    // weekendForecast reads the 3 days after the Thursday before them.
    const fri = weekendOf(day)[0];
    const days = weekendForecast(addDays(fri, -1), byTown.Bend) ?? [];
    return weekendWeather(days, day);
  } catch {
    return { bad: false };
  }
}

/**
 * Just before a park pairings post goes out: is each event anchor still
 * on, at the same time? A canceled, removed or moved event drops only its
 * slide, and the post is redrawn; under 3 pairs left, it's skipped and
 * James hears. Null when every event still holds.
 */
export async function pruneMashup(
  post: PostRow,
  now: Date,
): Promise<string | null> {
  const spec = post.spec as PostSpec;
  const m = spec.facts.mashup;
  if (!m?.pairs.some((p) => p.event)) return null;
  const rows = await eventRows();
  // Still on, the same day and time, at the same venue, with the same title.
  const holds = (ev: NonNullable<MashupRow["event"]>) =>
    eventHolds(ev, rows, now);
  const all = rowsOf(spec);
  const keep = all.filter((r) => !r.event || holds(r.event));
  if (keep.length === all.length) return null;
  const dropped = all.length - keep.length;
  const skip = async (why: string) => {
    await setPost(post.id, { status: "skipped", reason: why });
    tell(post, "skipped", `Skipped just before it went out: ${why}`);
    return "skipped (events changed)";
  };
  if (keep.length < PAIRS_MIN)
    return skip(
      `${dropped} of its events were canceled, removed or changed, leaving under ${PAIRS_MIN} pairs.`,
    );
  const theme = m.theme as MashupTheme;
  const month = Number(post.slotDate.slice(5, 7));
  const facts = rowFacts(keep, m);
  const copy = mashupCopy(theme, facts, month, m.variant ?? 0, post.slotDate);
  const compose = (tags: readonly Tag[]) =>
    withPostLink(
      composeMashup(theme, keep, copy, {
        month,
        cycle: m.cycle,
        dms: dmsOn(),
        tags,
        variant: m.variant ?? 0,
        weather: facts.weather,
        shops: m.shops ?? null,
        slotDate: post.slotDate,
        // The redraw opens as the post did, and keeps its season rule.
        opener: spec.opener ?? null,
        seasonDraws: m.seasonDraws === true,
      }),
      post.id,
      post.slotDate,
    );
  // Checked again like any post (a bad tag drops, never the post).
  const o = { month, recent: [], slotDate: post.slotDate };
  let next = compose(rowTags(keep));
  let problems = mashupProblems(next, null, o);
  if (problems.length) {
    next = compose([]);
    problems = mashupProblems(next, null, o);
  }
  if (problems.length)
    return skip(
      `the redraw without its changed events failed a check: ${problems.join(" ")}`,
    );
  const R = await render();
  const drawn = await R.renderChecked(next, []);
  const media = await R.storeMedia(drawn.files);
  const done = await db
    .update(socialPosts)
    .set({
      spec: next,
      media,
      caption: next.caption,
      body: next.facts.mashup ?? { pairs: [] },
      reason: `Redrawn without ${dropped} event${dropped === 1 ? "" : "s"} that changed.`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(socialPosts.id, post.id), eq(socialPosts.status, "queued")))
    .returning({ id: socialPosts.id });
  expireSocial();
  if (done.length)
    await layoutFlagged(post, next.slides.length, drawn.problems);
  // Not queued any more (skipped meanwhile): never publish the old one.
  return done.length
    ? `redrawn without ${dropped} changed event(s)`
    : "no longer queued";
}

/** A social run past this long leaves pairing page births to the next. */
const BIRTH_BEFORE_MS = 180_000;

/** Places requests at most per make, and per Pacific day (the key's quota is about 100). */
export const PLACES_PER_MAKE = 15;
export const PLACES_PER_DAY = 60;

/**
 * The Places budget for one make: each request takes one of the make's 15
 * and one of the day's 60 (counted in places_usage, atomically, so runs
 * at once can't overspend). Spent: a fatal PlacesError (the week skips).
 */
export function placesBudget(now: Date, perMake = PLACES_PER_MAKE) {
  let left = perMake;
  const day = pacific(now).date;
  return async () => {
    if (left <= 0)
      throw new PlacesError(
        `Places: this make's ${perMake} requests are used`,
        false,
        true,
      );
    left--;
    const got = await db
      .insert(placesUsage)
      .values({ day, requests: 1 })
      .onConflictDoUpdate({
        target: placesUsage.day,
        set: { requests: sql`${placesUsage.requests} + 1` },
        setWhere: sql`${placesUsage.requests} < ${PLACES_PER_DAY}`,
      })
      .returning({ requests: placesUsage.requests });
    if (!got.length)
      throw new PlacesError(
        `Places: today's ${PLACES_PER_DAY} requests are used`,
        false,
        true,
      );
  };
}

/** Parks with their points (the pairings measure from them). */
export async function parkPoints() {
  return db
    .select({
      slug: parks.slug,
      name: parks.name,
      city: parks.city,
      lat: parks.lat,
      lng: parks.lng,
      status: parks.status,
      play: parks.play,
      features: parks.features,
      approvedAt: parks.approvedAt,
    })
    .from(parks);
}

/**
 * Monday's park pairings, made by code on a mashup week (the weeks
 * alternate with Wednesday's Unpack: lib/social/mashup.ts mashupParity),
 * from 5 am Pacific that morning, with Places fetched then (parks and
 * indoor places only: from Monday a weekend event is too likely to
 * change; eventAnchorsAllowed), and the weather mix from that morning's
 * forecast, 5 days out: the Mac makes the
 * pairing reel from it, and it goes out at 7:45 pm only if that reel
 * doesn't (runSocial, pairingHold). A holiday Unpack handed in for the
 * week wins: then there's no pairings post. Fewer than 3 pairs in every
 * theme, or no key: skipped, and James hears. A Places error throws: the
 * next run tries again until it's late.
 */
export async function ensureMashup(
  now: Date,
  {
    placesFetch,
    placesBackoffMs,
    forecastFetch,
  }: {
    placesFetch?: typeof fetch;
    placesBackoffMs?: number;
    /** The National Weather Service (tests stub it). */
    forecastFetch?: typeof fetch;
  } = {},
): Promise<string> {
  const weekOf = mondayOf(pacific(now).date);
  const { date, publishAt } = slotFor("mashup", weekOf);
  if (pacific(now).date !== date) return "not its day";
  if (!mashupParity(weekOf)) return "an Unpack week";
  if (await slotTaken("mashup", date)) return "already made";
  // The week's Unpack, if the routine handed one in: the holiday Unpack
  // (the Sunday before). Only this week's: never next week's Sunday.
  const [unpack] = await db
    .select({ id: socialPosts.id })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "unpack"),
        inArray(socialPosts.status, LIVE),
        gte(socialPosts.slotDate, addDays(weekOf, -1)),
        lte(socialPosts.slotDate, date),
      ),
    );
  if (unpack) return "the week's Unpack has the slot";
  if (
    now.getTime() <
    pacificInstant(date, MASHUP_MAKE_FROM.hh, MASHUP_MAKE_FROM.mm).getTime()
  )
    return "not yet";
  const skip = async (reason: string) => {
    await upsertPost({
      kind: "mashup",
      slotDate: date,
      publishAt,
      origin: "code",
      body: { pairs: [] },
      spec: emptySpec("mashup"),
      media: [],
      report: null,
      status: "skipped",
      reason,
    });
    alertLater({
      key: `social:skip:mashup:${date}`,
      subject: "Instagram park pairings skipped",
      text: `The park pairings carousel for ${date} was skipped: ${reason}`,
      everyMinutes: 24 * 60,
    });
    return reason;
  };
  if (now.getTime() > publishAt.getTime() + LATE_LIMIT_MIN * 60_000)
    return skip("Over 2 hours late.");
  let key: string;
  try {
    key = placesKey();
  } catch {
    return skip("GOOGLE_PLACES_KEY isn't set, so no places could be checked.");
  }
  const month = Number(date.slice(5, 7));
  // Season draws on (/admin): anchors sell only what's worth it on the
  // weekend's days; the post is stamped so its reel keeps the rule.
  // Unreadable twice: no make this run (never an unstamped carousel made
  // by mistake); the next run reads it again.
  let drawsState = await seasonDrawsState();
  if (drawsState === "unknown") drawsState = await seasonDrawsState();
  if (drawsState === "unknown")
    return "Season draws couldn't be read: trying again next run.";
  const seasonDraws = drawsState === "on";
  const draws = seasonDraws ? outingMonths(date) : undefined;
  const spend = placesBudget(now);
  // Well inside the cron's 300 s: rendering and storing come after.
  const deadline = Date.now() + 120_000;
  const [points, profiles, history, recent, cooling] = await Promise.all([
    parkPoints(),
    currentProfiles(now),
    mashupHistory(date),
    recentPosts(),
    instagramCooling(date, { kind: "mashup", slotDate: date }),
  ]);
  const postable = postableParks(
    points.map((p) => ({
      ...p,
      approved: p.approvedAt != null,
    })),
    profiles,
    CATALOG,
    month,
    cooling,
    draws,
  );
  // Each park's evergreen reel line, fixed now; a park without one sits out.
  const vetted = seasonDraws
    ? withCardLines(postable, profiles, month)
    : postable;
  const [rows, weather] = await Promise.all([
    eventRows(),
    weekendWeatherNow(date, forecastFetch),
  ]);
  // A Monday set pairs with no weekend events (more likely to change by
  // Saturday); a set made closer to the weekend may.
  const events = eventAnchorsAllowed(date)
    ? eventAnchors(eventInputs(rows.values(), date, now), date)
    : [];
  const anchors = [...vetted, ...indoorAnchors(cooling), ...events];
  // Places are searched in the parks' towns (the indoor places and events
  // are in the same towns): the budget stays small.
  const searchIn = vetted;
  const made = await makeMashup({
    month,
    slotDate: date,
    seasonDraws,
    parks: anchors,
    weather,
    // An indoor place's hours: any trouble (a stale id, the budget) means
    // "not open" for this make, never a skipped week; a stale id tells James.
    indoorHours: (id) =>
      placeHours(id, { key, fetchImpl: placesFetch, spend, deadline }).catch(
        (e) => {
          if (
            !/requests are used|out of time|daily quota|429/.test(
              (e as Error).message,
            )
          )
            alertLater({
              key: `social:indoor-hours:${id}`,
              subject: "An indoor place's hours didn't load",
              text: `Places couldn't read the hours for ${id} (${(e as Error).message}). If it keeps failing, rebuild data/indoor-places.json (scripts/indoor-places.mts).`,
              everyMinutes: 7 * 24 * 60,
            });
          return null;
        },
      ),
    // A chosen place's description: any trouble means none on its card;
    // a refusal that won't pass by itself (a field, the key) tells James.
    placeTexts: (id) =>
      placeTexts(id, { key, fetchImpl: placesFetch, spend, deadline }).catch(
        (e) => {
          if (
            !/requests are used|out of time|daily quota|429|\(5\d\d/.test(
              (e as Error).message,
            )
          )
            alertLater({
              key: "social:place-texts",
              subject: "Places' descriptions didn't load",
              text: `Places couldn't read a place's description for the pairings (${(e as Error).message}), so its card has none. If it keeps failing, check the Places key and its field mask (lib/social/places.ts placeTexts).`,
              everyMinutes: 7 * 24 * 60,
            });
          return null;
        },
      ),
    history,
    recent: recent.map((r) => ({
      kind: r.kind as PostKind,
      slotDate: r.slotDate,
      modelText: (r.spec as PostSpec).modelText ?? "",
      opener: (r.spec as PostSpec).opener ?? null,
    })),
    breaks: CATALOG.breaks,
    dms: dmsOn(),
    places: (theme) =>
      themePlaces(theme, searchIn, month, {
        key,
        fetchImpl: placesFetch,
        backoffMs: placesBackoffMs,
        spend,
        deadline,
      }),
    deadline,
  });
  // The day's quota, our cap, a refused key or the run's time: skip once
  // and tell James, never throw and start over next run.
  if (!made.ok && made.fatal) return skip(made.fatal);
  if (!made.ok)
    return skip(
      `No theme had 3 good pairs: ${made.tried.map((t) => `${THEME_LABEL[t.theme]}: ${t.why}`).join("; ")}`,
    );
  const R = await render();
  const drawn = await R.renderChecked(made.spec, []);
  const media = await R.storeMedia(drawn.files);
  const id = await upsertPost({
    kind: "mashup",
    slotDate: date,
    publishAt,
    origin: "code",
    // Place ids and our parks only: nothing else of Google's is kept.
    body: made.spec.facts.mashup ?? { pairs: [] },
    spec: made.spec,
    media,
    report: {
      errors: [],
      warnings: layoutWarnings(drawn),
      cut: made.tried.map((t) => `${THEME_LABEL[t.theme]}: ${t.why}`),
    },
  });
  if (id != null)
    await layoutFlagged(
      { id, kind: "mashup", slotDate: date },
      made.spec.slides.length,
      drawn.problems,
    );
  return id == null ? "slot already going out" : `made (${made.theme})`;
}

function emptySpec(kind: PostKind): PostSpec {
  return {
    kind,
    size: kind === "story" ? "story" : "feed",
    slides: [],
    alts: [],
    caption: null,
    fbCaption: null,
    headline: "",
    modelText: "",
    facts: { parks: [], events: [], venues: [], issue: null },
  };
}

// --- The publisher ---------------------------------------------------------------

export type RunResult = {
  action: "paused" | "busy" | "ran";
  notes: string[];
};

async function takeLease(owner: string): Promise<boolean> {
  await getSocialSettings();
  const got = await db
    .update(newsSettings)
    .set({
      socialLockUntil: sql`now() + interval '10 minutes'`,
      socialLockOwner: owner,
    })
    .where(
      and(
        eq(newsSettings.id, 1),
        sql`(${newsSettings.socialLockUntil} is null or ${newsSettings.socialLockUntil} < now())`,
      ),
    )
    .returning({ id: newsSettings.id });
  return got.length > 0;
}

async function releaseLease(owner: string) {
  await db
    .update(newsSettings)
    .set({ socialLockUntil: null, socialLockOwner: null })
    .where(
      and(eq(newsSettings.id, 1), eq(newsSettings.socialLockOwner, owner)),
    );
}

const mediaUrl = (f: MediaFile) => `${SITE_URL}/social/m/${f.sha}.${f.ext}`;

async function setPost(
  id: number,
  patch: Partial<typeof socialPosts.$inferInsert>,
) {
  await db
    .update(socialPosts)
    .set({ ...patch, updatedAt: sql`now()` })
    .where(eq(socialPosts.id, id));
  // A post went out (or didn't): the public grid and pages follow.
  if (patch.status) expireSocial();
}

/**
 * Move a post on only from the status it's in (and never with a story
 * James refused at its head): false when it isn't, because a veto or a
 * skip landed since this run read it. Then it never goes further.
 */
async function movePost(
  id: number,
  from: string,
  patch: Partial<typeof socialPosts.$inferInsert>,
): Promise<boolean> {
  const done = await db
    .update(socialPosts)
    .set({ ...patch, updatedAt: sql`now()` })
    .where(
      and(
        eq(socialPosts.id, id),
        eq(socialPosts.status, from),
        sql`coalesce(${socialPosts.spec} #>> '{facts,news,items,0,refused}', 'false') <> 'true'`,
      ),
    )
    .returning({ id: socialPosts.id });
  if (done.length && patch.status) expireSocial();
  return done.length > 0;
}

function tell(
  post: PostRow,
  what: string,
  text: string,
  everyMinutes = 24 * 60,
) {
  alertLater({
    key: `social:${what}:${post.id}`,
    subject: `Instagram ${post.kind} for ${post.slotDate}: ${what}`,
    // A pairing reel's alerts name it (the words are the weekly reel's).
    text: isPairingPost(post)
      ? text.replace(/\b([Tt])he weekly reel\b/g, "$1he pairing reel")
      : text,
    everyMinutes,
  });
}

const tooLate = (post: PostRow, now: Date) =>
  now.getTime() - post.publishAt.getTime() > LATE_LIMIT_MIN * 60_000;

/** What the post sends Meta: one image, a Story, or a carousel. */
function containersFor(post: PostRow): {
  children: { imageUrl: string; altText: string }[];
  parent:
    | { kind: "image"; imageUrl: string; caption: string; altText: string }
    | { kind: "carousel"; caption: string }
    | { kind: "story"; imageUrl: string };
} {
  const media = post.media as MediaFile[];
  const caption = post.caption ?? "";
  if (post.kind === "story")
    return {
      children: [],
      parent: { kind: "story", imageUrl: mediaUrl(media[0]) },
    };
  if (media.length === 1)
    return {
      children: [],
      parent: {
        kind: "image",
        imageUrl: mediaUrl(media[0]),
        caption,
        altText: media[0].alt,
      },
    };
  return {
    children: media.map((m) => ({ imageUrl: mediaUrl(m), altText: m.alt })),
    parent: { kind: "carousel", caption },
  };
}

async function factsHold(post: PostRow, now: Date): Promise<string | null> {
  const [all, events] = await Promise.all([parkInfos(), eventRows()]);
  return stillTrue((post.spec as PostSpec).facts, {
    now,
    catalog: CATALOG,
    parks: all,
    events,
  });
}

/**
 * One cron run (every 15 minutes in each window). Kill switch and
 * SOCIAL_PUBLISH=off first; then make Thursday's and Friday's code posts;
 * then for each due post: re-check its facts, create its container 30
 * minutes ahead, and publish once Meta says FINISHED and its time has
 * come. Dry run (the default) stops before Meta and mails James the
 * preview instead. A post 2 hours late is skipped.
 */
export async function runSocial(
  now = new Date(),
  {
    fetchImpl,
    placesFetch,
    placesBackoffMs,
    forecastFetch,
    newsFetch,
  }: {
    fetchImpl?: typeof fetch;
    placesFetch?: typeof fetch;
    placesBackoffMs?: number;
    forecastFetch?: typeof fetch;
    /** Bend family news's page reader (tests stub it). */
    newsFetch?: (url: string) => Promise<NewsPage>;
  } = {},
): Promise<RunResult> {
  const settings = await getSocialSettings();
  if (envKilled() || !settings.enabled)
    return {
      action: "paused",
      notes: [
        envKilled() ? "SOCIAL_PUBLISH is off." : "The kill switch is on.",
      ],
    };
  const startedAt = Date.now();
  const owner = randomUUID();
  if (!(await takeLease(owner)))
    return { action: "busy", notes: ["Another run has the lease."] };
  const notes: string[] = [];
  try {
    const wd = pacific(now).weekday;
    // Thursday from 6 pm Pacific is the weekly reel's own window (vercel.json
    // */15 2-5 * * 5): only the reel posts and the reel's week check run, so
    // nothing else is made, posted or skip-alerted outside its usual hours.
    const reelOnly = wd === 4 && pacific(now).minutes >= REEL_CHECK_MIN;
    if (wd === 2)
      try {
        notes.push(`events_week: ${await ensureEventsWeek(now)}`);
      } catch (e) {
        notes.push(`events_week: failed (${(e as Error).message})`);
        alertLater({
          key: `social:make:events_week:${pacific(now).date}`,
          subject: "Instagram events roundup: making it failed",
          text: `Making the family events roundup threw an error (${(e as Error).message}). The next run tries again until the slot is 2 hours late.`,
          everyMinutes: 6 * 60,
        });
      }
    // This week's pinned news story, re-read once a day: unpinned when it
    // stops holding.
    await import("./bend-news-store")
      .then((m) => m.bendNewsPinCheck(now, newsFetch))
      .then((r) => r.forEach((x) => notes.push(`bend_news ${x}`)))
      .catch((e) =>
        notes.push(`bend_news pin check failed (${(e as Error).message})`),
      );
    if (wd === 0 || wd === 1)
      // Bend family news is handed in by the Sunday news routine: nothing
      // queued by Sunday 9 pm, or nothing at Monday's slot, and James hears.
      // And James's preview of a queued one goes out again until it does.
      await import("./bend-news-store")
        .then(async (m) => {
          for (const p of await m.bendNewsPreviews(now))
            notes.push(`bend_news ${p}`);
          return wd === 0 ? m.bendNewsTomorrow(now) : m.bendNewsMissing(now);
        })
        .then((r) => notes.push(`bend_news: ${r}`))
        .catch((e) =>
          notes.push(`bend_news: failed (${(e as Error).message})`),
        );
    if (wd === SLOTS.mashup.weekday)
      try {
        notes.push(
          `mashup: ${await ensureMashup(now, { placesFetch, placesBackoffMs, forecastFetch })}`,
        );
      } catch (e) {
        notes.push(`mashup: failed (${(e as Error).message})`);
        alertLater({
          key: `social:make:mashup:${pacific(now).date}`,
          subject: "Instagram park pairings: making it failed",
          text: `Making the park pairings carousel threw an error (${(e as Error).message}). The next run tries again until the slot is 2 hours late.`,
          everyMinutes: 6 * 60,
        });
      }
    for (const kind of [wd === 4 ? "teaser" : null, wd === 5 ? "story" : null])
      if (kind && !reelOnly)
        try {
          notes.push(
            `${kind}: ${await ensureCodePost(kind as "teaser" | "story", now)}`,
          );
        } catch (e) {
          notes.push(`${kind}: failed (${(e as Error).message})`);
          alertLater({
            key: `social:make:${kind}:${pacific(now).date}`,
            subject: `Instagram ${kind}: making it failed`,
            text: `Making the ${kind} from the sent issue threw an error (${(e as Error).message}). The next run tries again until the slot is 2 hours late.`,
            everyMinutes: 6 * 60,
          });
        }

    const live =
      !settings.dryRun && process.env.VERCEL_ENV === "production"
        ? graphOpts(fetchImpl)
        : null;
    if (!settings.dryRun && !live)
      notes.push(
        process.env.VERCEL_ENV === "production"
          ? "Dry run off but IG_ACCESS_TOKEN or IG_USER_ID is missing: treated as a dry run."
          : "Not production: treated as a dry run.",
      );

    const due = await db
      .select()
      .from(socialPosts)
      .where(
        and(
          inArray(socialPosts.status, ["queued", "creating", "publishing"]),
          lt(
            socialPosts.publishAt,
            new Date(now.getTime() + CREATE_LEAD_MIN * 60_000),
          ),
        ),
      )
      .orderBy(socialPosts.publishAt);
    let quota: number | null | undefined;
    // The weekly reel has its own mode (off | stage | live) in place of
    // dry run; the kill switch, SOCIAL_PUBLISH=off and production-only
    // still hold.
    const reelsMode = await getReelsMode(settings.dryRun);
    const reelCtx: ReelCtx = {
      mode: reelsMode,
      production: process.env.VERCEL_ENV === "production",
      o: process.env.VERCEL_ENV === "production" ? graphOpts(fetchImpl) : null,
      quota: async (o) => {
        if (quota === undefined)
          quota = await publishingQuota(o).catch(() => null);
        return quota;
      },
    };
    // Reels first: a pairing reel that can't go lets its carousel go in
    // this same run.
    const ordered = [
      ...due.filter((p) => p.kind === "reel"),
      ...due.filter((p) => p.kind !== "reel"),
    ];
    for (const post of ordered) {
      if (post.kind === "reel") {
        await reelStep(post, now, reelCtx, notes);
        continue;
      }
      if (reelOnly) continue;
      const lateBy = now.getTime() - post.publishAt.getTime();
      if (
        post.kind === "park_post" &&
        post.slotDate >= PARK_POST_RETIRED &&
        (post.status === "queued" || post.status === "creating")
      ) {
        // One park a week: a Monday park post queued (by the old routine)
        // for a retired Monday never goes out, nor one claimed mid-run:
        // its containers may exist, but nothing is public before publish.
        // Unless Meta says its container went out: then it's recorded.
        if (post.status === "creating" && post.containerId && live) {
          const st = await containerStatus(post.containerId, live).catch(
            () => null,
          );
          if (!st && !tooLate(post, now)) {
            notes.push(`${post.id}: retired park post, status unknown`);
            continue;
          }
          if (st?.code === "PUBLISHED") {
            await setPost(post.id, {
              status: "published",
              publishedAt: new Date(),
              reason: null,
            });
            notes.push(`${post.id}: published (resolved)`);
            continue;
          }
        }
        await setPost(post.id, { status: "skipped", reason: RETIRED });
        notes.push(`${post.id}: skipped (the Monday park post is retired)`);
        continue;
      }
      if (post.kind === "mashup" && post.status === "queued") {
        // The pairing reel made from it goes in its place: never both.
        const held = await pairingHold(post, reelsMode);
        if (held === "out" || held === "maybe" || held === "stopped") {
          await setPost(post.id, {
            status: "skipped",
            reason:
              held === "out"
                ? "The pairing reel went out in its place."
                : held === "maybe"
                  ? "The pairing reel may be up (its publish never confirmed), so the carousel stays home."
                  : "James said not this week's pairings (Don't post this one, on its reel).",
          });
          notes.push(`${post.id}: skipped (the pairing reel has the slot)`);
          continue;
        }
        if (held === "hold") {
          notes.push(`${post.id}: held for the pairing reel`);
          continue;
        }
      }
      if (post.status === "queued") {
        if (tooLate(post, now)) {
          await setPost(post.id, {
            status: "skipped",
            reason: post.reason
              ? `Over 2 hours late (${post.reason}).`
              : "Over 2 hours late.",
          });
          tell(
            post,
            "skipped",
            `It was over 2 hours late${post.reason ? ` (last error: ${post.reason})` : ""}, so it was skipped. Nothing went out.`,
          );
          notes.push(`${post.id}: skipped (late)`);
          continue;
        }
        if (post.kind === "mashup") {
          // An event anchor that changed drops its slide (or the post).
          const pruned = await pruneMashup(post, now).catch((e) => {
            tell(
              post,
              "event re-check failed",
              `Re-checking its events before it goes out failed (${(e as Error).message}). The next run tries again until it's 2 hours late.`,
              6 * 60,
            );
            return `prune failed (${(e as Error).message})`;
          });
          if (pruned) {
            notes.push(`${post.id}: ${pruned}`);
            continue;
          }
        }
        if (post.kind === "bend_news") {
          // Bend family news: its switch, then every item's page again.
          const held = await import("./bend-news-store")
            .then((m) => m.bendNewsGate(post, now, newsFetch))
            .catch((e) => {
              tell(
                post,
                "news re-check failed",
                `Re-checking its sources before it goes out failed (${(e as Error).message}). The next run tries again until it's 2 hours late.`,
                6 * 60,
              );
              return `news re-check failed (${(e as Error).message})`;
            });
          if (held) {
            notes.push(`${post.id}: ${held}`);
            continue;
          }
        }
        const broken = await factsHold(post, now);
        if (broken && post.kind === "events_week") {
          // One event changed: redraw the roundup without it (the next run
          // publishes the new one), or skip it below 4 events.
          const made = await ensureEventsWeek(now, { rebuild: true }).catch(
            (e) => `failed (${(e as Error).message})`,
          );
          notes.push(`${post.id}: ${broken} Roundup: ${made}`);
          continue;
        }
        if (broken) {
          await setPost(post.id, { status: "skipped", reason: broken });
          tell(post, "skipped", `Skipped just before it went out: ${broken}`);
          notes.push(`${post.id}: skipped (${broken})`);
          continue;
        }
        if (!live) {
          const moved = await movePost(post.id, "queued", {
            status: "dry_run",
            reason: settings.dryRun
              ? "Dry run."
              : "Not live (no production token).",
          });
          if (!moved) {
            notes.push(`${post.id}: no longer queued`);
            continue;
          }
          const n = (post.spec as PostSpec).slides.length;
          tell(
            post,
            "dry run",
            [
              "Dry run: this post would have gone out now. Nothing was sent to Instagram.",
              "",
              ...previewUrls(post.id, n),
              "",
              post.caption ?? "(Story: no caption)",
            ].join("\n"),
          );
          notes.push(`${post.id}: dry run`);
          continue;
        }
        if (quota === undefined)
          quota = await publishingQuota(live).catch(() => null);
        if (quota != null && quota >= DAILY_PUBLISH_LIMIT) {
          await setPost(post.id, {
            status: "skipped",
            reason: "Daily publishing limit reached.",
          });
          tell(
            post,
            "skipped",
            `Meta's publishing limit is used up (${quota} in 24 hours).`,
          );
          notes.push(`${post.id}: skipped (quota)`);
          continue;
        }
        await createStep(post, live, notes, now);
        continue;
      }
      if (!live) continue; // a live post caught by a switch to dry run waits
      if (post.status === "creating") {
        if (tooLate(post, now)) {
          await setPost(post.id, {
            status: "skipped",
            reason: "Not ready 2 hours after its time.",
          });
          tell(
            post,
            "skipped",
            `It wasn't out 2 hours after its time, so it was skipped. Nothing went out.${post.reason ? ` The last word from Meta or the run: ${post.reason}` : ""}`,
          );
          continue;
        }
        if (!post.containerId) {
          await createStep(post, live, notes, now);
          continue;
        }
        if (lateBy < 0) continue; // ready early: wait for its minute
        await publishStep(post, live, notes);
        continue;
      }
      if (post.status === "publishing")
        await resolvePublishing(post, live, notes, now);
    }
    if (reelOnly) {
      if (reelsMode !== "off")
        await reelWeekCheck(now, notes).catch((e) =>
          notes.push(`reel check: failed (${(e as Error).message})`),
        );
      return { action: "ran", notes };
    }
    // The pairing day from 6 pm: a park pairings week with no pairing reel.
    if (
      wd === SLOTS.mashup.weekday &&
      pacific(now).minutes >= REEL_CHECK_MIN &&
      reelsMode !== "off"
    )
      await pairingWeekCheck(now, notes).catch((e) =>
        notes.push(`pairing reel check: failed (${(e as Error).message})`),
      );
    if (Date.now() - startedAt < BIRTH_BEFORE_MS)
      await import("@/lib/pairing-pages-data")
        .then((m) => m.birthPairingPages(now))
        .then((r) => {
          if (r.born.length) notes.push(`pairing pages: ${r.born.join(", ")}`);
        })
        .catch((e) =>
          notes.push(`pairing pages: failed (${(e as Error).message})`),
        );
    // After the feed posts, never before: an echo can't hold one up.
    await runEchoes(now, live, notes, startedAt).catch((e) =>
      notes.push(`echo: failed (${(e as Error).message})`),
    );
    return { action: "ran", notes };
  } finally {
    await releaseLease(owner);
  }
}

/**
 * The handles an organization's site links right now (its registry
 * entry's forward page, fetched plainly with our honest User-Agent), for
 * a renamed account. Any trouble: none.
 */
async function forwardHandlesNow(
  domain: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const entry = REGISTRY.entries[domain];
  if (!entry) return [];
  const res = await fetchImpl(entry.forward, {
    headers: { "user-agent": UA, accept: "text/html" },
    redirect: "follow",
    signal: AbortSignal.timeout(5_000),
    cache: "no-store",
  });
  if (!res.ok || siteDomain(res.url || entry.forward) !== domain) return [];
  return igLinksIn((await res.text()).slice(0, 3_000_000));
}

async function createStep(
  post: PostRow,
  o: GraphOpts,
  notes: string[],
  now: Date,
) {
  // Claim it first (queued to creating, only from queued): a veto or a
  // skip that landed since this run read it wins, and nothing is made.
  if (
    post.status === "queued" &&
    !(await movePost(post.id, "queued", { status: "creating" }))
  ) {
    notes.push(`${post.id}: no longer queued`);
    return;
  }
  // It moved on, or James refused its story while it was being made: a
  // refused one is skipped here (nothing of it is public before publish).
  const stop = async () => {
    const done = await db
      .update(socialPosts)
      .set({
        status: "skipped",
        reason: "James said don't post this one (stopped before it went up).",
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(socialPosts.id, post.id),
          eq(socialPosts.status, "creating"),
          sql`${socialPosts.spec} #>> '{facts,news,items,0,refused}' = 'true'`,
        ),
      )
      .returning({ id: socialPosts.id });
    if (done.length) expireSocial();
    notes.push(`${post.id}: no longer creating`);
  };
  const final = await publishCaption(post, {
    // Fresh answers (each post publishes once), within a small budget.
    discover: (h) => businessDiscovery(h, o),
    forwardHandles: (d) => forwardHandlesNow(d, o.fetchImpl),
  });
  for (const n of final.notes) notes.push(`${post.id}: ${n}`);
  if (final.caption !== post.caption)
    await setPost(post.id, { caption: final.caption });
  const plan = containersFor({ ...post, caption: final.caption });
  try {
    let childIds = post.childIds ?? [];
    if (
      plan.parent.kind === "carousel" &&
      childIds.length !== plan.children.length
    ) {
      childIds = [];
      for (const c of plan.children)
        childIds.push(
          await createContainer(
            {
              kind: "carousel_item",
              imageUrl: c.imageUrl,
              altText: c.altText,
            },
            o,
          ),
        );
      if (!(await movePost(post.id, "creating", { childIds }))) return stop();
    }
    // Read its status again right before the container that can publish,
    // and its story: James's veto works until this moment.
    const [still] = await db
      .select({
        status: socialPosts.status,
        refused: sql<boolean>`coalesce(${socialPosts.spec} #>> '{facts,news,items,0,refused}', 'false') = 'true'`,
      })
      .from(socialPosts)
      .where(eq(socialPosts.id, post.id));
    if (still?.status !== "creating" || still.refused) return stop();
    const containerId = await createContainer(
      plan.parent.kind === "carousel"
        ? { kind: "carousel", children: childIds, caption: plan.parent.caption }
        : plan.parent,
      o,
    );
    if (!(await movePost(post.id, "creating", { containerId, reason: null })))
      return stop();
    notes.push(`${post.id}: container ${containerId}`);
  } catch (e) {
    const err = e as GraphError;
    if (err instanceof GraphError && err.retryable && !tooLate(post, now)) {
      // Nothing is public until media_publish: try again next run.
      await setPost(post.id, { reason: err.message });
      notes.push(`${post.id}: create retry (${err.message})`);
      return;
    }
    await setPost(post.id, {
      status: "failed",
      reason: (err?.message ?? "error").slice(0, 300),
    });
    tell(
      post,
      "failed",
      `Creating it on Instagram failed: ${err?.message}. Nothing went out.`,
    );
    notes.push(`${post.id}: failed`);
  }
}

async function publishStep(post: PostRow, o: GraphOpts, notes: string[]) {
  let status;
  try {
    status = await containerStatus(post.containerId!, o);
  } catch (e) {
    notes.push(`${post.id}: status unknown (${(e as Error).message})`);
    return;
  }
  if (status.code === "IN_PROGRESS") return;
  if (status.code === "ERROR" || status.code === "EXPIRED") {
    await setPost(post.id, {
      status: "failed",
      reason: `Meta: ${status.code} ${status.detail ?? ""}`.trim(),
    });
    tell(
      post,
      "failed",
      `Meta couldn't process it (${status.code}). Nothing went out.`,
    );
    return;
  }
  if (status.code === "PUBLISHED") {
    await setPost(post.id, { status: "published", publishedAt: new Date() });
    return;
  }
  // Claim it, so no other run ever publishes the same post.
  const claimed = await db
    .update(socialPosts)
    .set({ status: "publishing", updatedAt: sql`now()` })
    .where(and(eq(socialPosts.id, post.id), eq(socialPosts.status, "creating")))
    .returning({ id: socialPosts.id });
  if (!claimed.length) return;
  await publish(post, o, notes);
}

/**
 * media_publish, once. On any error, the container's status decides:
 * PUBLISHED means it went out; FINISHED with a retryable error goes back
 * to `creating` for the next run (a container can't publish twice);
 * anything else fails. If even the status can't be read, the post stays
 * `publishing` and the next run asks again.
 */
async function publish(post: PostRow, o: GraphOpts, notes: string[]) {
  try {
    const mediaId = await publishContainer(post.containerId!, o);
    await setPost(post.id, {
      status: "published",
      igMediaId: mediaId,
      publishedAt: new Date(),
      reason: null,
    });
    notes.push(`${post.id}: published ${mediaId}`);
    if (post.kind === "reel") await reelPosted(post, mediaId, o, notes);
    else if (facebookOn()) await crossPost(post, notes);
  } catch (e) {
    const err = e as GraphError;
    const retryable = publishRetryable(err);
    let status;
    try {
      status = await containerStatus(post.containerId!, o);
    } catch {
      await setPost(post.id, { reason: err?.message ?? "error" });
      notes.push(`${post.id}: publish unclear (${err?.message})`);
      return;
    }
    if (status.code === "PUBLISHED") {
      await setPost(post.id, {
        status: "published",
        publishedAt: new Date(),
        reason: null,
      });
      tell(
        post,
        "published (no media id)",
        "It went out, but Meta's answer was lost, so its media id isn't recorded (keyword DMs skip it).",
      );
      notes.push(`${post.id}: published (resolved)`);
      if (post.kind === "reel") await reelPosted(post, null, o, notes);
      return;
    }
    if (
      err instanceof GraphError &&
      err.ambiguous &&
      status.code !== "ERROR" &&
      status.code !== "EXPIRED"
    ) {
      // Meta may still be acting on it: the next run asks the container.
      await setPost(post.id, { reason: err.message });
      notes.push(`${post.id}: publish unclear (${err.message})`);
      return;
    }
    if (status.code === "FINISHED" && retryable) {
      await setPost(post.id, {
        status: "creating",
        reason: graphWhy(err).slice(0, 300),
      });
      notes.push(`${post.id}: publish retry (${graphWhy(err)})`);
      return;
    }
    await setPost(post.id, {
      status: "failed",
      reason: graphWhy(err).slice(0, 300),
    });
    tell(
      post,
      "failed",
      `Publishing failed: ${graphWhy(err)}. Nothing went out.`,
    );
  }
}

/** A publish that didn't answer: ask the container (it publishes once, ever). */
async function resolvePublishing(
  post: PostRow,
  o: GraphOpts,
  notes: string[],
  now: Date,
) {
  let status;
  try {
    status = await containerStatus(post.containerId!, o);
  } catch {
    if (tooLate(post, now)) {
      await setPost(post.id, {
        status: "failed",
        reason: "Publish never confirmed, and Meta's status can't be read.",
        // A reel's resend is refused while this is on it (it may be up).
        ...(post.kind === "reel"
          ? { report: { ...reelReport(post.report), unconfirmed: true } }
          : {}),
      });
      tell(
        post,
        "unclear",
        post.kind === "reel"
          ? "Publishing the weekly reel didn't answer, and its status still can't be read 2 hours later. It may already be up. Check @bendplaypassport first. Don't resend."
          : "Publishing didn't answer and its status still can't be read 2 hours later. Check @bendplaypassport: it may or may not be up.",
      );
    }
    return;
  }
  if (status.code === "PUBLISHED") {
    await setPost(post.id, {
      status: "published",
      publishedAt: new Date(),
      reason: null,
    });
    tell(
      post,
      "published (no media id)",
      "It went out, but Meta's answer was lost, so its media id isn't recorded (keyword DMs skip it).",
    );
    notes.push(`${post.id}: published (resolved)`);
    if (post.kind === "reel") await reelPosted(post, null, o, notes);
    return;
  }
  if (status.code === "FINISHED" && !tooLate(post, now)) {
    await publish(post, o, notes);
    return;
  }
  await setPost(post.id, {
    status: "failed",
    reason: `Unclear publish, then ${status.code}.`,
  });
  tell(
    post,
    "failed",
    "Publishing didn't answer and the post never showed as published. Nothing went out.",
  );
}

// --- The weekly reel (kind reel, lib/reels/autopost.ts) ----------------------

/** Thursday 6 pm Pacific: the week's reel post or skip is there by now. */
const REEL_CHECK_MIN = 18 * 60;
/** Thursday 9:30 pm Pacific: a reel post not out yet won't be tonight. */
const REEL_LATE_MIN = 21 * 60 + 30;

type ReelCtx = {
  /** The effective mode (REELS_MODE, /admin, capped at stage by dry run). */
  mode: ReelsMode;
  /** VERCEL_ENV is production. */
  production: boolean;
  /** Meta, in production only (null: nothing goes to Meta). */
  o: GraphOpts | null;
  /** Meta's publishing count, read once a run. */
  quota: (o: GraphOpts) => Promise<number | null>;
};

/** What every reel alert ends with: the runbook (docs/reels.md). */
const REEL_RUNBOOK =
  'To send it again tonight: /admin/reels ("Try again"), or on James\'s Mac, pnpm reel:publish --auto --at now with the production env (docs/reels.md, "Runbook"). The next cron run picks it up.';

/** A pairing reel's post (on a park pairings Monday), by its spec. */
const isPairingPost = (post: { kind: string; spec: unknown }) =>
  post.kind === "reel" && (post.spec as { kind?: unknown })?.kind === "pairing";

/**
 * A pairing reel's give-up time: past its slot by this long and still
 * waiting or being made (a container Meta never finished, a create that
 * keeps retrying), it's skipped so the carousel goes in its place.
 */
export const PAIRING_GIVE_UP_MIN = 40;

/**
 * Will the carousel go in a pairing reel's place? Only while it's still
 * queued, not 2 hours late, and its own facts still hold (a closed park
 * stops both); never when Meta's daily limit stopped the reel.
 */
async function carouselGoes(
  slotDate: string,
  now: Date,
): Promise<
  | { goes: true; already?: boolean }
  | { goes: false; why: string; mayBeUp?: boolean }
> {
  const [c] = await db
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "mashup"),
        eq(socialPosts.slotDate, slotDate),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  if (!c) return { goes: false, why: "there's no carousel this week" };
  // Being made, going up or out: it went in the reel's place already.
  if (["creating", "publishing", "published"].includes(c.status))
    return { goes: true, already: true };
  // The publisher's own verdict (pairingHold), so the alert and the
  // publisher never disagree.
  const held = await pairingHold(
    c,
    await getReelsMode((await getSocialSettings()).dryRun),
  );
  if (held === "maybe" || held === "out")
    return { goes: false, why: "the reel may be up", mayBeUp: true };
  if (held === "stopped")
    return { goes: false, why: "James said not this week's pairings" };
  if (held === "hold")
    return { goes: false, why: "it waits while the reel is still going" };
  if (c.status !== "queued")
    return { goes: false, why: `the carousel is ${c.status}` };
  if (tooLate(c, now))
    return { goes: false, why: "the carousel is over 2 hours late too" };
  const broken = await factsHold(c, now);
  if (broken)
    return { goes: false, why: `the carousel can't go either: ${broken}` };
  return { goes: true };
}

/**
 * A reel's alert, with the runbook. A pairing reel's says whether the
 * carousel goes in its place (and so has no runbook: the carousel goes
 * in this same run, so there's nothing to send again), or why not.
 */
async function tellReel(
  post: PostRow,
  what: string,
  text: string,
  // The run's own time: whether the carousel still goes reads it (never
  // the clock, which a slow run or a test has moved past).
  o: { now: Date; carousel?: false; runbook?: false },
) {
  if (!isPairingPost(post)) {
    // A reel that may be up has no runbook: every resend refuses it.
    tell(post, what, o.runbook === false ? text : `${text}\n\n${REEL_RUNBOOK}`);
    return;
  }
  const c =
    o.carousel === false
      ? { goes: false as const, why: "Meta's daily limit stops it too" }
      : await carouselGoes(post.slotDate, o.now).catch((e: Error) => ({
          goes: false as const,
          why: e.message,
        }));
  tell(
    post,
    `pairing reel ${what}`,
    `${text}\n\n${
      !c.goes && c.mayBeUp
        ? "The carousel stays home because the reel may be up. Check @bendplaypassport."
        : c.goes && c.already
          ? "The park pairings carousel went (or is going) out in its place, so the week has its pairings."
          : c.goes
            ? "The park pairings carousel goes out in its place (at 7:45 pm, or at the next run if that's past), so the week still has its pairings."
            : `The park pairings carousel won't go in its place (${c.why}), so there are no pairings on Instagram this week.`
    }`,
  );
}

/** Parks' names as the drafter has them (data/parks.json). */
const PARK_NAMES: ReadonlyMap<string, string> = new Map(
  (parksJson as { slug: string; name: string }[]).map((p) => [p.slug, p.name]),
);

/** A reel post skipped, and why (the admin's chip reads `why`). */
async function skipReel(post: PostRow, why: SkipWhy, reason: string) {
  await setPost(post.id, {
    status: "skipped",
    reason: reason.slice(0, 300),
    report: { ...reelReport(post.report), why },
  });
}

/**
 * Did this post's current container or an earlier one go out (a publish
 * whose answer was lost)? "unknown": one couldn't be read.
 */
async function reelWentOut(
  post: PostRow,
  o: GraphOpts,
): Promise<"published" | "unknown" | "no"> {
  if (post.containerId) {
    try {
      if ((await containerStatus(post.containerId, o)).code === "PUBLISHED")
        return "published";
    } catch {
      return "unknown";
    }
  }
  return earlierWentOut(post, o);
}

/**
 * Did one of this post's earlier containers go out after all (a publish
 * whose answer was lost)? Asked before any new container is made, so a
 * resend never posts twice. "unknown": one couldn't be read (wait).
 */
async function earlierWentOut(
  post: PostRow,
  o: GraphOpts,
): Promise<"published" | "unknown" | "no"> {
  const ids = reelReport(post.report).previous ?? [];
  for (const id of ids) {
    try {
      if ((await containerStatus(id, o)).code === "PUBLISHED")
        return "published";
    } catch {
      return "unknown";
    }
  }
  return "no";
}

/**
 * One reel post's turn in a run. Queued: the late rule, the facts
 * re-check, then its container (with music) 30 minutes ahead. Creating:
 * Meta's status; an ERROR with music makes it again once without; at
 * FINISHED, stage mode records `staged` and stops, live mode publishes at
 * its minute. Publishing resolves as for every post, but only live mode
 * ever calls media_publish. Off: left alone (a post past its window is
 * skipped quietly).
 */
async function reelStep(
  post: PostRow,
  now: Date,
  ctx: ReelCtx,
  notes: string[],
) {
  const { o, mode } = ctx;
  if (post.status === "publishing") {
    if (!o) return;
    if (mode === "live") {
      await resolvePublishing(post, o, notes, now);
      return;
    }
    // Not live any more: never publish. Only a post that went out is
    // settled as out; anything else stops here.
    let status;
    try {
      status = await containerStatus(post.containerId!, o);
    } catch {
      if (tooLate(post, now)) await resolvePublishing(post, o, notes, now);
      return;
    }
    if (status.code === "PUBLISHED") {
      await setPost(post.id, {
        status: "published",
        publishedAt: new Date(),
        reason: null,
      });
      await reelPosted(post, null, o, notes);
      return;
    }
    // Its publish was claimed, so a call may be in flight: it may still
    // go up. Unconfirmed: never sent again, and (a pairing reel) its
    // carousel stays home.
    await setPost(post.id, {
      status: "failed",
      reason: `Reels mode turned ${mode} while it was going up (Meta: ${status.code}). Not published by us.`,
      report: { ...reelReport(post.report), unconfirmed: true },
    });
    await tellReel(
      post,
      "not sent",
      `Reels mode turned ${mode === "stage" ? "to practice" : mode} while the weekly reel was going up, so it wasn't published. Check @bendplaypassport: if it isn't up, nothing went out. Don't resend.`,
      { now, runbook: false },
    );
    return;
  }
  // A pairing reel never keeps its carousel waiting for good: past its
  // give-up time still waiting or being made, or being made when reels
  // went Off, it's skipped (only from queued or creating, so it can't be
  // publishing), and the carousel goes in this same run.
  if (
    isPairingPost(post) &&
    (post.status === "queued" || post.status === "creating")
  ) {
    const late =
      now.getTime() - post.publishAt.getTime() > PAIRING_GIVE_UP_MIN * 60_000;
    const off = mode === "off" && (post.status === "creating" || late);
    if ((late || off) && post.status === "creating" && o) {
      // Its containers first: one that went out (a publish whose answer
      // was lost) is settled as out, which keeps the carousel home; one
      // that can't be read waits (until 2 hours late: then it may be up).
      const went = await reelWentOut(post, o);
      if (went === "published") {
        await setPost(post.id, {
          status: "published",
          publishedAt: new Date(),
          reason: "Its container had gone out.",
        });
        await reelPosted(post, null, o, notes);
        tell(
          post,
          "published (no media id)",
          "The pairing reel went out from an earlier try (Meta's answer was lost then), so it was settled as out and its carousel stays home. Its media id isn't recorded.",
        );
        notes.push(`${post.id}: had gone out`);
        return;
      }
      if (went === "unknown") {
        // Two hours, counted inclusively: the evening's last run can land
        // exactly then (9:45 pm in winter), and there's no run after it.
        if (
          now.getTime() - post.publishAt.getTime() <
          LATE_LIMIT_MIN * 60_000
        ) {
          notes.push(`${post.id}: container unreadable; next run`);
          return;
        }
        await setPost(post.id, {
          status: "failed",
          reason: "Its container's status still can't be read 2 hours later.",
          report: { ...reelReport(post.report), unconfirmed: true },
        });
        await tellReel(
          post,
          "unconfirmed",
          "The pairing reel's container status still can't be read 2 hours after its time. It may be up: check @bendplaypassport first. Don't resend.",
          { now, runbook: false },
        );
        return;
      }
    }
    if (late || off) {
      const reason = off
        ? "Reels mode was off."
        : `Not out ${PAIRING_GIVE_UP_MIN} minutes after its time${post.reason ? ` (${post.reason})` : ""}.`;
      const done = await db
        .update(socialPosts)
        .set({
          status: "skipped",
          reason,
          report: { ...reelReport(post.report), why: off ? "off" : "late" },
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(socialPosts.id, post.id),
            inArray(socialPosts.status, ["queued", "creating"]),
          ),
        )
        .returning({ id: socialPosts.id });
      if (!done.length) return;
      notes.push(`${post.id}: skipped (${off ? "reels off" : "gave up"})`);
      if (!off)
        await tellReel(
          post,
          "skipped",
          `The pairing reel wasn't out ${PAIRING_GIVE_UP_MIN} minutes after its time${post.status === "creating" ? " (Meta hadn't finished it)" : ""}, so it was skipped. Nothing went out.`,
          { now },
        );
      return;
    }
  }
  if (mode === "off") {
    if (tooLate(post, now)) {
      await skipReel(post, "off", "Reels mode was off.");
      notes.push(`${post.id}: skipped (reels off)`);
    }
    return;
  }
  if (post.status === "queued") {
    if (tooLate(post, now)) {
      await skipReel(
        post,
        "late",
        post.reason
          ? `Over 2 hours late (${post.reason}).`
          : "Over 2 hours late.",
      );
      await tellReel(
        post,
        "skipped",
        `The weekly reel was over 2 hours late${post.reason ? ` (last error: ${post.reason})` : ""}, so it was skipped. Nothing went out.`,
        { now },
      );
      notes.push(`${post.id}: skipped (late)`);
      return;
    }
    if (!hasReel(post.body)) {
      await setPost(post.id, {
        status: "failed",
        reason: "No reel files on the post.",
      });
      await tellReel(
        post,
        "failed",
        "The reel post has no video. Nothing went out.",
        { now },
      );
      return;
    }
    if (isPairingPost(post)) {
      const wrong = await pairingReelProblem(post, now);
      if (wrong) {
        await skipReel(post, wrong.why, wrong.text);
        await tellReel(
          post,
          "skipped",
          `Skipped just before it went out. ${wrong.text} Nothing went out.`,
          { now },
        );
        notes.push(`${post.id}: skipped (${wrong.why})`);
        return;
      }
    } else {
      const broken = reelFactsProblem(
        post.spec,
        [...(await eventRows()).values()],
        { now, parkNames: PARK_NAMES },
      );
      if (broken) {
        await skipReel(post, "facts", broken);
        await tellReel(
          post,
          "skipped",
          `Skipped just before it went out. ${broken} Nothing went out. The 2:37 pm re-draft on James's Mac normally catches this; re-draft and publish again with --at now if there's still time.`,
          { now },
        );
        notes.push(`${post.id}: skipped (facts)`);
        return;
      }
    }
    if (!o) {
      if (ctx.production) {
        // Production with no token is a real problem, never a quiet dry run.
        await setPost(post.id, {
          status: "failed",
          reason: "IG_ACCESS_TOKEN or IG_USER_ID is missing.",
        });
        await tellReel(
          post,
          "not sent",
          "IG_ACCESS_TOKEN or IG_USER_ID is missing in Vercel's production env, so the weekly reel wasn't sent. Nothing went out.",
          { now },
        );
        notes.push(`${post.id}: not sent (no token)`);
        return;
      }
      await setPost(post.id, {
        status: "dry_run",
        reason: "Not production.",
      });
      notes.push(`${post.id}: dry run`);
      return;
    }
    const used = await ctx.quota(o);
    if (used != null && used >= DAILY_PUBLISH_LIMIT) {
      await skipReel(post, "quota", "Daily publishing limit reached.");
      await tellReel(
        post,
        "skipped",
        `Meta's publishing limit is used up (${used} in 24 hours).`,
        { now, carousel: false },
      );
      notes.push(`${post.id}: skipped (quota)`);
      return;
    }
    // Claimed first: from here the Mac can't replace it (only a queued
    // post is replaced), and a replacement that landed since this run
    // read it wins (its body, with the version and files, moved).
    const claimed = await db
      .update(socialPosts)
      .set({ status: "creating", updatedAt: sql`now()` })
      .where(
        and(
          eq(socialPosts.id, post.id),
          eq(socialPosts.status, "queued"),
          sql`${socialPosts.body} = ${JSON.stringify(post.body)}::jsonb`,
          eq(socialPosts.publishAt, post.publishAt),
        ),
      )
      .returning({ id: socialPosts.id });
    if (!claimed.length) {
      notes.push(`${post.id}: changed while this run read it; next run`);
      return;
    }
    await reelCreate(post, o, notes, now, true);
    return;
  }
  if (post.status !== "creating" || !o) return;
  if (tooLate(post, now)) {
    await skipReel(post, "late", "Not ready 2 hours after its time.");
    await tellReel(
      post,
      "skipped",
      "Meta hadn't finished the weekly reel 2 hours after its time, so it was skipped. Nothing went out.",
      { now },
    );
    return;
  }
  if (!post.containerId) {
    // A create that hit a retryable error: try it again (its music kept).
    await reelCreate(
      post,
      o,
      notes,
      now,
      !reelReport(post.report).droppedAudio,
    );
    return;
  }
  let status;
  try {
    status = await containerStatus(post.containerId, o);
  } catch (e) {
    notes.push(`${post.id}: status unknown (${(e as Error).message})`);
    return;
  }
  const report = reelReport(post.report);
  if (status.code === "IN_PROGRESS") return;
  if (status.code === "ERROR" || status.code === "EXPIRED") {
    if (
      status.code === "ERROR" &&
      report.audio?.from === "trending" &&
      !report.droppedAudio
    ) {
      // A trending song Meta wouldn't take: once more with the week's
      // search (its id stays in tried, so it's never picked again).
      notes.push(
        `${post.id}: ERROR with a trending song; again with the search`,
      );
      const next: ReelReport = { ...report };
      delete next.audio;
      delete next.music;
      delete next.pick;
      await setPost(post.id, {
        containerId: null,
        report: next,
        reason:
          `Meta: ERROR with a trending song ${status.detail ?? ""}`.trim(),
      });
      await reelCreate(
        { ...post, containerId: null, report: next },
        o,
        notes,
        now,
        true,
      );
      return;
    }
    if (status.code === "ERROR" && report.audio && !report.droppedAudio) {
      // The music is the likely cause (2207082 on a video with no audio
      // stream): once more, with none. The ERRORed container stays on
      // record (report.previous).
      notes.push(`${post.id}: ERROR with music; again without`);
      const next = { ...report, droppedAudio: true };
      await setPost(post.id, {
        containerId: null,
        report: next,
        reason: `Meta: ERROR with music ${status.detail ?? ""}`.trim(),
      });
      await reelCreate(
        { ...post, containerId: null, report: next },
        o,
        notes,
        now,
        false,
      );
      return;
    }
    await setPost(post.id, {
      status: "failed",
      reason: `Meta: ${status.code} ${status.detail ?? ""}`.trim(),
    });
    await tellReel(
      post,
      "failed",
      `Meta couldn't process the weekly reel (${status.code}${status.detail ? `: ${status.detail}` : ""}). Nothing went out.`,
      { now },
    );
    return;
  }
  if (status.code === "PUBLISHED") {
    await setPost(post.id, { status: "published", publishedAt: new Date() });
    await reelPosted(post, null, o, notes);
    return;
  }
  // FINISHED.
  if (mode === "stage") {
    await setPost(post.id, {
      status: "staged",
      reason: `Practice worked: Meta finished it${report.audio ? ` with "${report.audio.title}" (${report.audio.artist})` : " with no music"}. Never published.`,
      report: {
        ...report,
        staged: { containerId: post.containerId, at: now.toISOString() },
      },
    });
    notes.push(`${post.id}: staged ${post.containerId}`);
    return;
  }
  if (now.getTime() < post.publishAt.getTime()) return; // its minute
  // Claim it, so no other run ever publishes the same post.
  const claimed = await db
    .update(socialPosts)
    .set({ status: "publishing", updatedAt: sql`now()` })
    .where(and(eq(socialPosts.id, post.id), eq(socialPosts.status, "creating")))
    .returning({ id: socialPosts.id });
  if (!claimed.length) return;
  await publish(post, o, notes);
}

/**
 * The songs of the last reel posts that had one (every attempt's song
 * counts, so a failed or skipped one's too), but this post's. The Mac's
 * trending pick reads it too (scripts/reels/music-pick.mts).
 */
export async function recentReelAudio(exceptId: number): Promise<Set<string>> {
  const rows = await db
    .select({ report: socialPosts.report })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "reel"),
        sql`${socialPosts.id} <> ${exceptId}`,
        sql`${socialPosts.status} <> 'replaced'`,
        // Only posts that had a song: a quiet week or a silent reel
        // doesn't use up one of the 8.
        sql`(${socialPosts.report} -> 'audio' ->> 'id' is not null
          or jsonb_array_length(coalesce(${socialPosts.report} -> 'tried', '[]'::jsonb)) > 0)`,
      ),
    )
    .orderBy(desc(socialPosts.slotDate), desc(socialPosts.id))
    .limit(AUDIO_REPEAT_POSTS);
  const ids = new Set<string>();
  for (const r of rows) {
    const rep = reelReport(r.report);
    if (rep.audio?.id) ids.add(rep.audio.id);
    for (const id of rep.tried ?? []) ids.add(id);
  }
  return ids;
}

/**
 * Makes the reel's container: first, each container the post had before
 * is asked whether it went out (then it's published, never made again);
 * then the song (unless `withAudio` is false), the video and cover as
 * short-lived private Blob links made now (never stored), the caption,
 * shared to the feed. The song and the new container go on the post's
 * report whether or not the create works.
 */
async function reelCreate(
  post: PostRow,
  o: GraphOpts,
  notes: string[],
  now: Date,
  withAudio: boolean,
) {
  const body = post.body;
  if (!hasReel(body)) return;
  const report = reelReport(post.report);
  const before = await earlierWentOut(post, o);
  if (before === "published") {
    await setPost(post.id, {
      status: "published",
      publishedAt: new Date(),
      reason: "An earlier container had gone out.",
    });
    await reelPosted(post, null, o, notes);
    tell(
      post,
      "published (no media id)",
      "The weekly reel went out from an earlier try (Meta's answer was lost then), so it wasn't made again. Its media id isn't recorded.",
    );
    notes.push(`${post.id}: an earlier container was published`);
    return;
  }
  if (before === "unknown") {
    // Never a second container while an earlier one's fate is unknown.
    await setPost(post.id, {
      reason: "An earlier container's status can't be read yet.",
    });
    notes.push(`${post.id}: earlier container unreadable; next run`);
    return;
  }
  let audio = withAudio ? (report.audio ?? null) : null;
  let music = withAudio ? (report.music ?? null) : "Made again without music.";
  // A trending song picked on the Mac (music.ts TrendingPick), unless
  // it's stale or was used lately: then the week's search, as before.
  const pick = readPick(report.pick);
  if (withAudio && report.audio === undefined && pick) {
    const recent = await recentReelAudio(post.id);
    if (pickUsable(pick, { now, recent })) {
      const p = pick;
      audio = { id: p.id, title: p.title, artist: p.artist, from: "trending" };
      music = `Trending: ${p.title} (${p.artist}), picked on the Mac.`;
    }
  }
  if (withAudio && audio === null && report.audio === undefined) {
    const spec = post.spec as { week?: string };
    const keyword = isPairingPost(post)
      ? pairingMusicKeyword(spec.week ?? mondayOf(post.slotDate))
      : musicKeyword(spec.week ?? post.slotDate);
    try {
      const tracks = await searchAudio(keyword, o);
      // Every song the last reels used, and this post's own tries (a
      // trending song Meta wouldn't take is never tried again).
      const recent = await recentReelAudio(post.id);
      for (const id of report.tried ?? []) recent.add(id);
      audio = pickAudio(tracks, {
        reelSeconds: body.seconds,
        day: post.slotDate,
        recent,
      });
      music = audio
        ? `"${keyword}": ${audio.title} (${audio.artist}), from the ${audio.from}.`
        : `"${keyword}": nothing passed the music rules, and the allowlist is used up. No music.`;
    } catch (e) {
      audio = null;
      music = `The music search failed (${graphWhy(e)}). No music.`;
    }
  }
  const tried = [
    ...new Set([...(report.tried ?? []), ...(audio ? [audio.id] : [])]),
  ];
  const next: ReelReport = { ...report, audio, music, tried };
  try {
    // A pairing reel's caption tags its places' and anchors' accounts, as
    // the carousel's does: each is asked again now (one that changed or
    // went drops), never the video's words.
    let caption = post.caption ?? "";
    const spec = isPairingPost(post) ? (post.spec as ReelSpec) : null;
    if (spec?.pairing?.tags.length) {
      let final;
      try {
        final = await publishCaption(
          {
            kind: "mashup",
            caption,
            spec: { tags: spec.pairing.tags, caption: spec.caption },
          },
          {
            discover: (h) => businessDiscovery(h, o),
            forwardHandles: (d) => forwardHandlesNow(d, o.fetchImpl),
          },
        );
      } catch (e) {
        // Any trouble asking about the tags (not just Meta's): the next
        // run tries again (the give-up time ends the tries).
        await setPost(post.id, {
          reason: `Tag check: ${(e as Error).message}`.slice(0, 300),
          report: next,
        });
        notes.push(`${post.id}: tag check retry (${(e as Error).message})`);
        return;
      }
      for (const n of final.notes) notes.push(`${post.id}: ${n}`);
      if (final.caption != null && final.caption !== caption) {
        caption = final.caption;
        await setPost(post.id, { caption });
      }
    }
    const [videoUrl, coverUrl] = await Promise.all([
      privateLink(body.video),
      privateLink(body.cover),
    ]);
    const containerId = await createContainer(
      {
        kind: "reel",
        videoUrl,
        coverUrl,
        caption,
        audioId: audio?.id ?? null,
      },
      o,
    );
    await setPost(post.id, {
      status: "creating",
      containerId,
      reason: null,
      report: {
        ...next,
        previous: [...new Set([...(report.previous ?? []), containerId])],
      },
    });
    notes.push(
      `${post.id}: container ${containerId}${audio ? ` (${audio.title})` : " (no music)"}`,
    );
  } catch (e) {
    const err = e as GraphError;
    if (err instanceof GraphError && err.retryable && !tooLate(post, now)) {
      // Nothing is public until media_publish: the next run tries again
      // (the post stays creating with no container).
      await setPost(post.id, { reason: err.message, report: next });
      notes.push(`${post.id}: create retry (${err.message})`);
      return;
    }
    await setPost(post.id, {
      status: "failed",
      reason: (err?.message ?? "error").slice(0, 300),
      report: next,
    });
    await tellReel(
      post,
      "failed",
      `Making the weekly reel on Instagram failed: ${err?.message}. Nothing went out.`,
      { now },
    );
    notes.push(`${post.id}: failed`);
  }
}

/**
 * The reel went out: its reels row is posted, with the media id, link and
 * time copied over (the insights loop reads it by media id).
 */
async function reelPosted(
  post: PostRow,
  mediaId: string | null,
  o: GraphOpts,
  notes: string[],
) {
  if (!hasReel(post.body)) return;
  let link: { permalink: string | null; timestamp: string | null } = {
    permalink: null,
    timestamp: null,
  };
  if (mediaId) link = await mediaLink(mediaId, o).catch(() => link);
  const at = link.timestamp ? new Date(link.timestamp) : null;
  const done = await markAutoPosted(post.body.reelId, {
    mediaId,
    permalink: link.permalink,
    at: at && !Number.isNaN(at.getTime()) ? at : null,
  }).catch((e: Error) => `failed (${e.message})`);
  notes.push(`${post.id}: reel ${post.body.reelId} posted (${String(done)})`);
  // A pairing reel went out: its carousel never does.
  if (isPairingPost(post)) await carouselGaveWay(post.slotDate, notes);
  if (done !== true)
    tell(
      post,
      "posted, not recorded",
      `The weekly reel went out${link.permalink ? ` (${link.permalink})` : ""}, but its reels row (${post.body.reelId}) couldn't be marked posted: ${String(done)}. /admin/reels may show it as ready.`,
    );
}

/**
 * Thursday from 6 pm Pacific: is the week's reel decided (a reel post, or
 * a thin week's skip, for this Thursday)? If not, James hears once. From
 * 9:30 pm, one still waiting or going up won't go out tonight: he hears
 * that too, rather than on Friday.
 */
async function reelWeekCheck(now: Date, notes: string[]) {
  const { date: today, minutes } = pacific(now);
  const [row] = await db
    .select({ id: socialPosts.id, status: socialPosts.status })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "reel"),
        eq(socialPosts.slotDate, today),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  if (!row) {
    notes.push("reel: nothing for this week");
    alertLater({
      key: `social:reel-missing:${today}`,
      subject: "Instagram reel: nothing for this weekend",
      text: `It's Thursday evening and there's no weekly reel post (and no skip) for ${today}. The Mac's 5:37 am, 9:37 am and 2:37 pm runs didn't hand one in: check ~/park-roulette-data/reels/status-*.json and the logs on James's Mac.\n\n${REEL_RUNBOOK}`,
      everyMinutes: 24 * 60,
    });
    return;
  }
  if (
    minutes >= REEL_LATE_MIN &&
    ["queued", "creating", "publishing"].includes(row.status)
  ) {
    notes.push(`reel: still ${row.status} at 9:30 pm`);
    alertLater({
      key: `social:reel-stuck:${today}`,
      subject: "Instagram reel: not out yet at 9:30 pm",
      text: `The weekly reel post (${row.id}) is still ${row.status} at 9:30 pm, and the publisher's last run tonight is ${lastRunTonight(today)}. ${row.status === "publishing" ? "Its publish hasn't answered: check @bendplaypassport first. Don't resend." : "If it isn't up by then, it won't go out tonight (it's skipped once it's 2 hours late)."}`,
      everyMinutes: 24 * 60,
    });
  }
}

// --- The pairing reel (lib/reels/pairing.ts) --------------------------------

/** "7:05 am" (Pacific). */
const clockOf = (d: Date) =>
  d
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/Los_Angeles",
    })
    .replace(" AM", " am")
    .replace(" PM", " pm");

/**
 * The publisher's last evening run after a day, in Pacific words: the
 * cron's evening window ends at 05:45 UTC (vercel.json), which is 9:45
 * pm in winter and 10:45 pm in summer.
 */
function lastRunTonight(day: string): string {
  return clockOf(new Date(`${addDays(day, 1)}T05:45:00Z`));
}

/** The pairing reel post for its day (never a replaced one), or null. */
async function pairingReelOn(slotDate: string): Promise<PostRow | null> {
  const rows = await db
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "reel"),
        eq(socialPosts.slotDate, slotDate),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  return rows.find(isPairingPost) ?? null;
}

/**
 * Does the pairing reel have this carousel's slot? "out": it went, so
 * the carousel never does. "maybe": its publish never answered (it may
 * be up), so the carousel never does either.
 * "stopped": James said "Don't post this one" on it, and the carousel has
 * the same pairs, so it doesn't go either. "hold": it's queued (reels
 * on), being made or publishing, so the carousel waits. Null: no reel, a
 * thin one, or one that surely didn't go (skipped, failed, a dry run, a
 * practice run), so the carousel goes, as it always did. With reels off
 * a queued reel never goes, so it doesn't hold.
 */
async function pairingHold(
  carousel: PostRow,
  mode: ReelsMode,
): Promise<"out" | "maybe" | "stopped" | "hold" | null> {
  const reel = await pairingReelOn(carousel.slotDate);
  if (!reel || !hasReel(reel.body)) return null;
  if (reel.status === "published") return "out";
  if (reel.status === "skipped" && reelReport(reel.report).why === "james")
    return "stopped";
  if (reel.status === "failed" && !neverWentOut(reel)) return "maybe";
  if (reel.status === "creating" || reel.status === "publishing") return "hold";
  if (reel.status === "queued") return mode === "off" ? null : "hold";
  return null;
}

/** The pairing reel went out: its carousel (still queued) is skipped. */
async function carouselGaveWay(slotDate: string, notes: string[]) {
  const done = await db
    .update(socialPosts)
    .set({
      status: "skipped",
      reason: "The pairing reel went out in its place.",
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(socialPosts.kind, "mashup"),
        eq(socialPosts.slotDate, slotDate),
        eq(socialPosts.status, "queued"),
      ),
    )
    .returning({ id: socialPosts.id });
  for (const r of done) notes.push(`${r.id}: skipped (the pairing reel went)`);
}

/**
 * The re-check right before a pairing reel's container (its video can't
 * change, so any change skips it and the carousel goes): the spec still
 * what its rows make, Google's names read under 30 days ago, its carousel
 * still queued with the same pairs, every park still open on the map,
 * and every event still on at the same time and place.
 */
async function pairingReelProblem(
  post: PostRow,
  now: Date,
): Promise<{ why: SkipWhy; text: string } | null> {
  const parsed = parseSpec(post.spec);
  if (!parsed.ok || parsed.spec.kind !== "pairing" || !parsed.spec.pairing)
    return { why: "facts", text: "Its spec doesn't parse as a pairing reel." };
  const spec = parsed.spec;
  const source = parsed.spec.pairing.source;
  const bad = renderProblems(spec, () => true);
  if (bad.length)
    return {
      why: "facts",
      text: `Its spec isn't what its pairs make: ${bad.slice(0, 2).join("; ")}.`,
    };
  const age = now.getTime() - Date.parse(source.namesAt);
  if (!(age < NAME_DAYS * 86_400_000))
    return {
      why: "facts",
      text: `Its place names were read from Google over ${NAME_DAYS} days ago.`,
    };
  const [carousel] = await db
    .select()
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "mashup"),
        eq(socialPosts.slotDate, post.slotDate),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  if (!carousel)
    return {
      why: "carousel",
      text: "Its park pairings carousel isn't there any more.",
    };
  if (carousel.id !== source.postId)
    return {
      why: "carousel",
      text: "The carousel was made again since the reel was made from it.",
    };
  if (carousel.status !== "queued")
    return {
      why: "carousel",
      text: `Its carousel is ${carousel.status}, so the reel gives way to it.`,
    };
  const mismatch = carouselMismatch(spec, carousel.spec as PostSpec);
  if (mismatch) return { why: "facts", text: mismatch };
  const rows = pairingRows(spec);
  const [parks, events] = await Promise.all([parkInfos(), eventRows()]);
  const closed = stillTrue(
    {
      parks: rows.filter((r) => r.kind === "park").map((r) => r.parkSlug),
      events: [],
      venues: [],
      issue: null,
    },
    { now, catalog: CATALOG, parks, events },
  );
  if (closed) return { why: "facts", text: closed };
  const moved = rows.filter(
    (r) => r.event && !eventHolds(r.event, events, now),
  );
  if (moved.length)
    return {
      why: "facts",
      text: `${moved.map((r) => r.park).join(", ")} changed (canceled, moved or retimed) since the reel was made.`,
    };
  return null;
}

/**
 * The pairing day (Monday) from 6 pm Pacific, on a park pairings week (a carousel for
 * today): no pairing reel handed in means the carousel goes at 7:45 pm.
 * James hears once (the Mac's runs didn't make one). From 9:30 pm, a
 * pairing reel still waiting or going up: he hears that too.
 */
async function pairingWeekCheck(now: Date, notes: string[]) {
  const { date: today, minutes } = pacific(now);
  const [carousel] = await db
    .select({
      id: socialPosts.id,
      status: socialPosts.status,
      createdAt: socialPosts.createdAt,
    })
    .from(socialPosts)
    .where(
      and(
        eq(socialPosts.kind, "mashup"),
        eq(socialPosts.slotDate, today),
        sql`${socialPosts.status} <> 'replaced'`,
      ),
    );
  const reel = await pairingReelOn(today);
  if (!reel && carousel?.status === "queued") {
    notes.push("pairing reel: none this week; the carousel goes");
    alertLater({
      key: `social:pairing-reel-missing:${today}`,
      subject: "Instagram pairing reel: none this week, the carousel goes",
      text: `It's the evening of ${today} and there's no pairing reel, so the park pairings carousel (post ${carousel.id}) goes out at 7:45 pm as before. ${
        carousel.createdAt.getTime() > pacificInstant(today, 10, 37).getTime()
          ? `The carousel itself was only made at ${clockOf(carousel.createdAt)}, after the Mac's last pairing run (10:37 am), so there was nothing to make a reel from: check why the morning's make (from 5 am) didn't happen (the social cron's notes in Vercel's logs).`
          : "The Mac's morning runs (6:37 am and 10:37 am) didn't hand one in: check ~/park-roulette-data/reels/status-pairing.json and the logs on James's Mac."
      }`,
      everyMinutes: 24 * 60,
    });
    return;
  }
  if (
    reel &&
    minutes >= REEL_LATE_MIN &&
    ["queued", "creating", "publishing"].includes(reel.status)
  ) {
    notes.push(`pairing reel: still ${reel.status} at 9:30 pm`);
    alertLater({
      key: `social:pairing-reel-stuck:${today}`,
      subject: "Instagram pairing reel: not out yet at 9:30 pm",
      text: `The pairing reel post (${reel.id}) is still ${reel.status} at 9:30 pm, and the publisher's last run tonight is ${lastRunTonight(today)}. ${
        reel.status === "publishing"
          ? "Its publish hasn't answered: check @bendplaypassport first. Don't resend. The carousel waits while it may be up."
          : "Its container's status can't be read, so it isn't given up yet (it may have gone out): check @bendplaypassport. The carousel waits until it's settled."
      }`,
      everyMinutes: 24 * 60,
    });
  }
}

async function crossPost(post: PostRow, notes: string[]) {
  const spec = post.spec as PostSpec;
  const page = pageIdEnv();
  const o = graphOpts();
  if (!spec.fbCaption || post.kind === "story" || !page || !o) return;
  try {
    const id = await facebookPost(
      page,
      {
        imageUrls: (post.media as MediaFile[]).map(mediaUrl),
        // Never an Instagram handle on Facebook.
        caption: withoutMentions(
          fbCaptionFor(spec.fbCaption, { ...post, spec })!,
        ),
      },
      o,
    );
    await setPost(post.id, { fbPostId: id });
    notes.push(`${post.id}: facebook ${id}`);
  } catch (e) {
    tell(
      post,
      "facebook failed",
      `The Facebook cross-post failed: ${(e as Error).message}. Instagram went out.`,
    );
  }
}

/**
 * /admin's preflight: create real containers for a queued post and read
 * their status, and never publish (an unpublished container expires in
 * 24 hours). It proves Meta can fetch our media and accepts the caption
 * and alt text. Nothing about the post changes.
 */
export async function preflight(
  id: number,
  fetchImpl?: typeof fetch,
): Promise<{ ok: boolean; lines: string[] }> {
  const o = graphOpts(fetchImpl);
  if (!o) return { ok: false, lines: ["No IG_ACCESS_TOKEN or IG_USER_ID."] };
  const post = await postById(id);
  if (!post || !["queued", "dry_run"].includes(post.status))
    return { ok: false, lines: ["Pick a queued or dry-run post."] };
  // A reel's own check is stage mode (a real container, never published).
  if (post.kind === "reel")
    return { ok: false, lines: ["Reels check themselves in stage mode."] };
  const plan = containersFor(post);
  const lines: string[] = [];
  try {
    const children: string[] = [];
    for (const c of plan.children)
      children.push(await createContainer({ kind: "carousel_item", ...c }, o));
    if (children.length)
      lines.push(`${children.length} slide containers made.`);
    const parent = await createContainer(
      plan.parent.kind === "carousel"
        ? { kind: "carousel", children, caption: plan.parent.caption }
        : plan.parent,
      o,
    );
    const s = await containerStatus(parent, o);
    lines.push(
      `Container ${parent}: ${s.code}${s.detail ? ` (${s.detail})` : ""}. Not published; it expires in 24 hours.`,
    );
    return { ok: s.code !== "ERROR" && s.code !== "EXPIRED", lines };
  } catch (e) {
    lines.push(`Meta refused it: ${(e as Error).message}`);
    return { ok: false, lines };
  }
}

// --- Reads ---------------------------------------------------------------------

/**
 * May Meta (or anyone) fetch this file? Only media of posts that passed
 * the checks: a slide while every photo of its post is still clear, a
 * Story echo frame while its own photo is (a photo-free frame always).
 */
export async function mediaAllowed(sha: string, ext: string): Promise<boolean> {
  const rows = await db
    .select({
      id: socialPosts.id,
      spec: socialPosts.spec,
      media: socialPosts.media,
      echoMedia: socialPosts.echoMedia,
      echoFrames: socialPosts.echoFrames,
    })
    .from(socialPosts)
    .where(
      and(
        inArray(socialPosts.status, LIVE),
        or(
          sql`${socialPosts.media} @> ${JSON.stringify([{ sha, ext }])}::jsonb`,
          sql`${socialPosts.echoMedia} @> ${JSON.stringify({ sha, ext })}::jsonb`,
          sql`${socialPosts.echoFrames} @> ${JSON.stringify([{ sha, ext }])}::jsonb`,
        ),
      ),
    )
    .limit(20);
  if (!rows.length) return false;
  const photosOf = (spec: unknown): PhotoRef[] =>
    ((spec as PostSpec | null)?.slides ?? []).flatMap((s) =>
      "photo" in s && s.photo ? [s.photo] : [],
    );
  // The looks at these posts' photos only (never the whole table).
  const frameOf = (r: (typeof rows)[number]) =>
    Array.isArray(r.echoFrames)
      ? (r.echoFrames as EchoFrame[]).find(
          (f) => f.sha === sha && f.ext === ext,
        )
      : undefined;
  const srcs = [
    ...new Set(
      rows.flatMap((r) => [
        ...photosOf(r.spec).map((p) => p.src),
        ...(frameOf(r)?.photo ? [frameOf(r)!.photo!.src] : []),
      ]),
    ),
  ];
  // Slides already drawn: any clear on their exact bytes, no flag at any size.
  const verdicts = verdictsOf(await verdictRows(srcs));
  for (const r of rows) {
    // A Story echo frame: photo-free is always fine; else its own photo
    // must still be clear on its exact bytes, as the echo itself judges.
    const frame = frameOf(r);
    if (frame) {
      if (!frame.photo || photoClear(frame.photo, verdicts)) return true;
      continue;
    }
    // An echo from before frames (one card from the cover): the same rule,
    // with the cover's photo.
    const echo = r.echoMedia as {
      sha?: string;
      ext?: string;
      photoFree?: boolean;
    } | null;
    if (echo?.sha === sha && echo.ext === ext) {
      const cover = photosOf({
        slides: (r.spec as PostSpec | null)?.slides?.slice(0, 1) ?? [],
      });
      if (echo.photoFree || cover.every((p) => photoClear(p, verdicts)))
        return true;
      continue;
    }
    // A slide: every photo of the post still clear on its exact bytes, and
    // never flagged since (the same rule as /social, links.ts publicMedia).
    if (photosOf(r.spec).every((p) => photoClear(p, verdicts))) return true;
  }
  return false;
}

/**
 * Redraw a queued writer post (Unpack, at home) with the current
 * layout: its stored draft is validated again exactly as on hand-in (today's
 * facts, cuts and checks), drawn again, and its spec, media and caption are
 * replaced in place, only while it's still queued (the publisher hasn't
 * claimed it). Without `apply`, nothing is stored or uploaded: the new
 * slides come back for review.
 */
export async function redrawQueued(
  id: number,
  { apply, now = new Date() }: { apply: boolean; now?: Date },
): Promise<
  | {
      ok: true;
      applied: boolean;
      report: { errors: string[]; warnings: string[]; cut: string[] };
      caption: string | null;
      slides: Rendered[];
      previews?: string[];
    }
  | { ok: false; error: string; errors?: string[]; cut?: string[] }
> {
  const post = await postById(id);
  if (!post) return { ok: false, error: "No such post." };
  if (post.status !== "queued")
    return { ok: false, error: `It's ${post.status}, not queued.` };
  if (post.kind === "park_post") return { ok: false, error: RETIRED };
  const draft = PostDraft.safeParse(post.body);
  if (!draft.success)
    return {
      ok: false,
      error: `It's a ${post.kind}, made by code (not a writer draft): it can't be redrawn this way.`,
    };
  // The week the draft was for: a Sunday school-break carousel is the day
  // before its week's Monday.
  const weekOf =
    draft.data.type === "unpack" && draft.data.slot === "sun"
      ? addDays(post.slotDate, 1)
      : mondayOf(post.slotDate);
  const ctx = {
    ...(await socialCtx(weekOf, now)),
    redraw: true,
    storedOpener: (post.spec as PostSpec).opener ?? null,
    // The season rule it was checked under, never today's switch.
    seasonDraws: (post.spec as PostSpec).seasonDraws === true,
  };
  const r = await validatePost(draft.data, weekOf, ctx);
  if (!r.ok || !r.spec)
    return {
      ok: false,
      error: "The draft no longer passes today's checks: nothing changed.",
      errors: r.errors,
      cut: r.cut,
    };
  if (r.slotDate !== post.slotDate)
    return { ok: false, error: "Its slot moved: nothing changed." };
  // The writer's carousels draw no photos.
  const R = await render();
  const spec = withPostLink(r.spec, id, post.slotDate);
  const drawn = await R.renderChecked(spec);
  // A writer's draft: held to the layout check, as at hand-in.
  if (drawn.problems.length)
    return {
      ok: false,
      error:
        "The redraw fails the layout check: nothing changed. The writer's copy needs changing (see errors).",
      errors: layoutErrors(spec.slides, drawn.problems),
    };
  const slides = drawn.files;
  const report = { errors: r.errors, warnings: r.warnings, cut: r.cut };
  if (!apply)
    return { ok: true, applied: false, report, caption: spec.caption, slides };
  const media = await R.storeMedia(slides);
  const done = await db
    .update(socialPosts)
    .set({
      spec,
      media,
      caption: spec.caption,
      // A downgrade mark is kept for good (the post never shows on /social).
      report: sql`${JSON.stringify(report)}::jsonb || case when ${socialPosts.report} ? 'downgraded' then jsonb_build_object('downgraded', ${socialPosts.report} -> 'downgraded') else '{}'::jsonb end`,
      reason: "Redrawn with the current layout.",
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(socialPosts.id, id),
        eq(socialPosts.status, "queued"),
        // Not yet in the publisher's hands: more than 35 minutes to go
        // (containers are made 30 minutes ahead), and no container made.
        sql`${socialPosts.publishAt} > now() + interval '35 minutes'`,
        sql`${socialPosts.containerId} is null`,
        sql`${socialPosts.childIds} is null`,
      ),
    )
    .returning({ id: socialPosts.id });
  if (!done.length)
    return {
      ok: false,
      error:
        "It left the queue, or is within 35 minutes of going out, meanwhile: nothing changed.",
    };
  console.info(`[social] post ${id} redrawn (${spec.slides.length} slides)`);
  return {
    ok: true,
    applied: true,
    report,
    caption: spec.caption,
    slides,
    previews: previewUrls(id, spec.slides.length),
  };
}

export async function postById(id: number): Promise<PostRow | null> {
  const [r] = await db.select().from(socialPosts).where(eq(socialPosts.id, id));
  return r ?? null;
}
