import { IG_HANDLE, OLD_IG_HANDLE } from "@/lib/brand";
import { z } from "zod";
import { MASHUP_THEMES } from "@/lib/social/model";
import { usedTags } from "@/lib/social/handles";
import { listProblems, softWhen } from "./list-format";
import { pairingProblems } from "./pairing";

export { softWhen };

/**
 * A reel spec: everything a reel says, in one JSON file
 * (scripts/reels/specs/<id>.json). The drafter (scripts/reels/draft.mts)
 * writes one with the picks and their facts and every line empty; the
 * weekly routine (.claude/commands/reel-week.md) writes the lines; the
 * renderer (scripts/reels/render.mts) refuses a spec that isn't finished.
 * Pure: no server imports, so tests and scripts share it.
 *
 * Text is plain text. A "\n" is a hand-made line break, and lines are
 * never wrapped for you: a line that doesn't fit is shrunk a little, or
 * the render fails. In the title, *one word* gets the yellow highlight.
 */

/**
 * A list reel ("This weekend with kids") and a pairing reel (the park
 * pairings, every other Monday) are made from data alone.
 */
export const REEL_KINDS = ["countdown", "weekend", "list", "pairing"] as const;
export type ReelKind = (typeof REEL_KINDS)[number];

/** Only "crayon" is built. "snow" and "map" are TODO hooks for later looks. */
export const THEMES = ["crayon", "snow", "map"] as const;
export const BUILT_THEMES: ReadonlySet<string> = new Set(["crayon"]);

export const ITEM_KINDS = ["park", "venue", "place", "event"] as const;

/** Hard limits a writer can see without a browser (the render also measures). */
export const LIMITS = {
  /** Characters on one line of a card's line (about 21 fit at 62 px). */
  sayChars: 24,
  /** Lines in a card's line; with a kid line too, each gets fewer. */
  sayLines: 4,
  sayLinesPaired: 3,
  /** A place's name, on one line. */
  nameChars: 22,
  /** The hook, the beat before #1 and the end: lines and characters. */
  callLines: 3,
  callChars: 26,
  titleLines: 2,
  titleChars: 28,
  subChars: 40,
  /** A chip: "SAT 10 AM", "Downtown library". */
  chipChars: 24,
  /** Instagram's own caps. */
  captionChars: 2200,
  hashtags: 30,
} as const;

/** A real calendar date (YYYY-MM-DD) that falls on a Monday. */
export function isMonday(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(d.getTime()) &&
    d.toISOString().slice(0, 10) === day &&
    d.getUTCDay() === 1
  );
}

const Text = z.string();

export const ReelItem = z.strictObject({
  /**
   * Rank (countdown: 1..5, #1 is the top) or order (weekend: 1..4; list:
   * 1..15, in page order).
   */
  n: z.number().int().min(1).max(15),
  kind: z.enum(ITEM_KINDS).default("park"),
  /** parks.json / indoor-places.json / kid_events slug, when there is one. */
  slug: z.string().optional(),
  name: Text,
  /** An <Icon> name from src/components/icons. */
  icon: z.string(),
  /** A second, smaller doodle on the card. */
  icon2: z.string().optional(),
  /** Our family's line (the parent's, when there's a kid line too). */
  say: Text,
  /** The kid's line ("Kid vs. parent" reels): shown above `say`. */
  sayKid: z.string().optional(),
  /** Weekend events: when and where, filled from data, never typed. */
  when: z.string().optional(),
  where: z.string().optional(),
  /**
   * Weekend events: the title exactly as stored. The card's name may cut
   * it, but only with its own words (never retitled by hand).
   */
  asListed: z.string().optional(),
  /**
   * A pairing reel's place line: written on the Monday run from the
   * pair's Google texts, in a Bend parent's voice (lib/reels/
   * pairing-lines.ts checks it). None: the card has no line for it.
   */
  aboutLine: z.string().max(500).optional(),
  /**
   * A pairing reel's play line, for a park: written on the Monday run
   * from our park profile, in the same voice (replacing the park's own
   * line on the card). None: the park's own line.
   */
  playLine: z.string().max(500).optional(),
  /**
   * What a park's play line may say, snapshotted when the reel was
   * drafted (pairing-lines.ts anchorFacts): the server checks the line
   * against this, so a profile edit later can't skip the reel.
   */
  playFacts: z.string().max(8000).optional(),
  /** The verified facts the line was written from (never on screen). */
  facts: z.array(z.string()).optional(),
  /**
   * List events, raw from data (publish compares them exactly): the
   * weekend days it's scheduled on, and its venue's town and name.
   */
  days: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  town: z.string().optional(),
  venue: z.string().optional(),
  /** List events: annual, one-off or a weekly regular (raw, from data). */
  eventKind: z.enum(["one_off", "series", "annual"]).optional(),
  /** List events: the time and place as the page shows them (made from data). */
  meta: z.string().optional(),
  /** List events: 1 is the best (the first kept when time or room runs out). */
  rank: z.number().int().min(1).optional(),
  /**
   * A pairing reel's pair: the park pairings carousel's row, as the
   * server made it (lib/social/compose.ts MashupRow). Shown words come
   * from it; the publisher re-checks its anchor before posting.
   */
  pair: z
    .strictObject({
      place: z.string(),
      park: z.string(),
      town: z.string(),
      apart: z.string(),
      walk: z.boolean(),
      trait: z.string(),
      placeId: z.string(),
      parkSlug: z.string(),
      site: z.string().nullable(),
      kind: z.enum(["park", "indoor", "event"]),
      label: z.string(),
      sheltered: z.boolean(),
      href: z.string(),
      anchorIcon: z.string(),
      // Season draws on: the card's evergreen line, fixed at make time.
      cardLine: z.string().optional(),
      // Google's texts about the place: facts for its line, never shown.
      google: z
        .strictObject({
          editorial: z.string().max(600).nullable().optional(),
          generative: z.string().max(600).nullable().optional(),
          review: z.string().max(600).nullable().optional(),
        })
        .optional(),
      event: z
        .strictObject({
          slug: z.string(),
          day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          start: z.string(),
          venue: z.string().nullable().optional(),
          title: z.string().optional(),
          host: z.string().nullable().optional(),
        })
        .optional(),
    })
    .optional(),
});
export type ReelItem = z.infer<typeof ReelItem>;
export type ReelPair = NonNullable<ReelItem["pair"]>;

/** A reel's id: also its spec's file name, Blob folder and page URL. */
export const REEL_ID = /^[a-z0-9][a-z0-9-]{2,60}$/;

export const ReelSpec = z.strictObject({
  /** "2026-11-favorites": the Blob folder, the row id and the page URL. */
  id: z.string().regex(REEL_ID),
  kind: z.enum(REEL_KINDS).default("countdown"),
  theme: z.enum(THEMES).default("crayon"),
  /** The Monday of the week it's for (YYYY-MM-DD). */
  week: z
    .string()
    .refine(isMonday, "week must be a real date that's a Monday (YYYY-MM-DD)")
    .optional(),
  /** What it's about, from data/reels-backlog.json ("favorites"). */
  topic: z.string().optional(),
  /** Where the picks came from: parks, indoor, pairings, events. */
  source: z.string().optional(),
  title: Text,
  sub: Text.default(""),
  hook: Text,
  /** The beat before #1 (countdown only). */
  drum: Text.default("And #1 is..."),
  end: Text,
  /** A list reel's hook teaser: its best-ranked events' names (from data). */
  teaser: z.string().optional(),
  items: z.array(ReelItem).min(1).max(15),
  /** A list reel's pages: a day and its events (by n). */
  pages: z
    .array(
      z.strictObject({
        day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        items: z.array(z.number().int().min(1)).min(1),
      }),
    )
    .optional(),
  caption: Text,
  songMood: Text,
  songIdeas: z.array(z.string()).default([]),
  /**
   * A pairing reel: what its carousel was made with (the theme, its
   * cycle, the copy variant and what shaped it, the caption's opener and
   * verified tags), and the carousel itself: its post and when Google's
   * names were read (they may show for 30 days from then).
   */
  pairing: z
    .strictObject({
      theme: z.enum(MASHUP_THEMES),
      cycle: z.number().int().min(1),
      variant: z.number().int().min(0),
      weather: z.enum(["wet", "snow", "cold"]).nullable(),
      shops: z.string().nullable(),
      opener: z.string().nullable(),
      /** Its carousel was made with season draws on (lib/season.ts). */
      seasonDraws: z.literal(true).optional(),
      tags: z.array(
        z.strictObject({
          domain: z.string(),
          handle: z.string(),
          igId: z.string(),
          role: z.enum(["host", "park", "place"]),
        }),
      ),
      source: z.strictObject({
        postId: z.number().int().min(1),
        namesAt: z.iso.datetime(),
      }),
    })
    .optional(),
});
export type ReelSpec = z.infer<typeof ReelSpec>;
export type ReelSpecInput = z.input<typeof ReelSpec>;

export type ParseResult =
  { ok: true; spec: ReelSpec } | { ok: false; problems: string[] };

/** The JSON's shape (a draft with empty lines parses fine). */
export function parseSpec(json: unknown): ParseResult {
  const r = ReelSpec.safeParse(json);
  if (r.success) return { ok: true, spec: r.data };
  return {
    ok: false,
    problems: r.error.issues.map(
      (i) => `${i.path.join(".") || "spec"}: ${i.message}`,
    ),
  };
}

/** Words of a name, for checking a cut name against its title. */
export const nameWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);

/** A card name uses only words its stored title has ("&" for "and" too). */
export function nameFromTitle(name: string, asListed: string): boolean {
  const have = new Set(nameWords(asListed));
  if (/&/.test(asListed)) have.add("and");
  if (have.has("and")) have.add("&");
  return nameWords(name).every((w) => have.has(w));
}

const MONTHS3 = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const md = (day: string) => {
  const [, m, d] = day.split("-").map(Number);
  return `${MONTHS3[m - 1]} ${d}`;
};

/** The weekend's dates for the hook card's sub: "Dec 4 to 6", "Jan 30 to Feb 1". */
export function weekendLabel(w: { from: string; to: string }): string {
  const [a, b] = [md(w.from), md(w.to)];
  return a.slice(0, 3) === b.slice(0, 3)
    ? `${a} to ${b.slice(4)}`
    : `${a} to ${b}`;
}

/**
 * One event's line in a weekend reel's caption, made from its chips
 * ("Tree Lighting: Sat 5 pm, Brandis Square"). The caption must carry
 * each one exactly, so a time or place is never retyped there either.
 */
export const captionLine = (i: Pick<ReelItem, "name" | "when" | "where">) =>
  `${i.name}: ${softWhen(i.when ?? "")}${i.where ? `, ${i.where}` : ""}`;

/** A time, a price or "free": data that never goes in a weekend line. */
export const EVENT_DATA_WORDS =
  /\b\d{1,2}(:\d{2})?\s?(am|pm|a\.m\.|p\.m\.)(?![a-z])|\bnoon\b|\$\s?\d|\bfree\b|\bdollars?\b/i;

/** Our family in a line: "we", "our kids"... */
const FAMILY_WORDS = /\b(we|we're|we'd|we'll|us|our|ours|kids?|kiddos?)\b/i;

/** "Lights, music, snacks": a list of things, not something we'd say. */
export function isNounList(s: string): boolean {
  const parts = s
    .replace(/\n/g, " ")
    .replace(/\band\b/gi, ",")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length >= 3 && parts.every((p) => p.split(/\s+/).length <= 3);
}

export const linesOf = (s: string) => s.split("\n");

/** The title without its *highlight* marks. */
export const plainTitle = (s: string) => s.replace(/\*/g, "");

/**
 * What scripts/reels/check-week.mts prints: the id the drafter gives the
 * week's weekend or list reel (<Monday>-weekend, <Monday>-list), whether
 * that reel exists and really is of that kind, and whether the given
 * week already has a top 5 (a weekend or list reel isn't one; a spec
 * that doesn't parse isn't anything).
 */
export function weekCheck(o: {
  week: string;
  kind: "weekend" | "list" | "pairing";
  row: { kind: ReelKind | undefined; version: number } | null;
  /** The kinds of the countdown week's reels (null: none asked). */
  countdownWeek: (ReelKind | undefined)[] | null;
}) {
  return {
    id: `${o.week}-${o.kind}`,
    exists: o.row?.kind === o.kind,
    version: o.row?.version ?? null,
    countdown: (o.countdownWeek ?? []).some((k) => k === "countdown"),
  };
}

/**
 * A reel's name on James's pages, one line: its title, and for a weekend
 * or list reel (the same title every week) its dates ("Our weekend in
 * Bend, Dec 4 to 6", "This weekend, Dec 4–6").
 */
export const reelName = (spec: Pick<ReelSpec, "title" | "kind" | "sub">) =>
  `${plainTitle(spec.title).replace(/\n/g, " ")}${spec.kind !== "countdown" && spec.sub ? `, ${spec.sub}` : ""}`;

/** Items in the order they're shown: #5 first in a countdown. */
export function showOrder(spec: Pick<ReelSpec, "kind" | "items">): ReelItem[] {
  const items = [...spec.items];
  return spec.kind === "countdown"
    ? items.sort((a, b) => b.n - a.n)
    : items.sort((a, b) => a.n - b.n);
}

/**
 * Everything that stops a render, in words a writer can act on. Empty
 * means ready. `isIcon` checks icon names (the renderer passes the real
 * kit's check; tests may pass their own).
 */
/** A link, a web or email address, a handle, or a domain-like word. */
export const LINKY =
  /:\/\/|www\.|@|\b[a-z0-9-]+\.(com|org|net|edu|gov|quest|us|io|co|app|dev|ly|me|info|biz|xyz|link|site|tv|gg|ai)\b/i;

export function renderProblems(
  spec: ReelSpec,
  isIcon: (name: string) => boolean,
): string[] {
  const out: string[] = [];
  const text = (
    where: string,
    s: string,
    max: { lines: number; chars: number },
  ) => {
    if (!s.trim()) {
      out.push(`${where} is empty`);
      return;
    }
    if (/[<>]/.test(s))
      out.push(`${where} has < or >: plain text only, "\\n" breaks a line`);
    const lines = linesOf(s);
    if (lines.length > max.lines)
      out.push(`${where} has ${lines.length} lines (at most ${max.lines})`);
    lines.forEach((l, i) => {
      if (!l.trim()) out.push(`${where} line ${i + 1} is blank`);
      if (l.length > max.chars)
        out.push(
          `${where} line ${i + 1} is too long (${l.length} characters, at most ${max.chars}): "${l}". ${max.lines > 1 ? 'Break it by hand with "\\n"' : "Shorten it"}`,
        );
    });
  };

  if (!BUILT_THEMES.has(spec.theme))
    out.push(`theme "${spec.theme}" isn't built yet (only "crayon")`);
  text("title", plainTitle(spec.title), {
    lines: LIMITS.titleLines,
    chars: LIMITS.titleChars,
  });
  if ((spec.title.match(/\*/g) ?? []).length % 2)
    out.push("title has an unmatched * (wrap one word: *favorite*)");
  if (spec.sub) text("sub", spec.sub, { lines: 1, chars: LIMITS.subChars });
  // A countdown's calls sit low (y 1380): two lines fit above the caption.
  const call = {
    lines: spec.kind === "countdown" ? 2 : LIMITS.callLines,
    chars: LIMITS.callChars,
  };
  text("hook", spec.hook, call);
  text("end", spec.end, call);
  if (spec.kind === "countdown") text("drum", spec.drum, call);
  if (!spec.caption.trim()) out.push("caption is empty");
  if (spec.caption.length > LIMITS.captionChars)
    out.push(
      `caption is ${spec.caption.length} characters (Instagram takes ${LIMITS.captionChars})`,
    );
  const tags = spec.caption.match(/#[\p{L}_][\p{L}\p{N}_]*/gu) ?? [];
  if (tags.length > LIMITS.hashtags)
    out.push(
      `caption has ${tags.length} hashtags (Instagram takes ${LIMITS.hashtags})`,
    );
  if (!spec.songMood.trim()) out.push("songMood is empty");
  // Nothing on screen or in James's email can be a link, an address or a
  // handle: those come from data or the renderer (our footer), never a
  // spec. The caption has its own rule (our handle is fine there).
  const fields: [string, string | undefined][] = [
    ["title", spec.title],
    ["sub", spec.sub],
    ["hook", spec.hook],
    ["drum", spec.drum],
    ["end", spec.end],
    ["songMood", spec.songMood],
    ["topic", spec.topic],
    ["source", spec.source],
    ...spec.songIdeas.map((v, i): [string, string] => [
      `songIdeas ${i + 1}`,
      v,
    ]),
    ...spec.items.flatMap((it): [string, string | undefined][] => [
      [`#${it.n} name`, it.name],
      [`#${it.n} say`, it.say],
      [`#${it.n} sayKid`, it.sayKid],
      [`#${it.n} when`, it.when],
      [`#${it.n} where`, it.where],
      [`#${it.n} asListed`, it.asListed],
      [`#${it.n} meta`, it.meta],
      [`#${it.n} town`, it.town],
      [`#${it.n} venue`, it.venue],
    ]),
    ["teaser", spec.teaser],
  ];
  for (const [where, v] of fields)
    if (v && LINKY.test(v))
      out.push(
        `${where} has a link, an address or a handle ("${v.match(LINKY)![0]}"): never in a reel`,
      );
  // Our own handle only, and no links (the link is in our bio).
  if (
    /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|net|quest|us|io)\b/i.test(
      spec.caption,
    )
  )
    out.push("caption has a link: the link lives in our bio");
  // A pairing reel's caption tags its places' and anchors' verified
  // accounts, as the carousel's does (lib/social/handles.ts).
  const tagged = new Set(
    (spec.kind === "pairing" && spec.pairing
      ? usedTags("mashup", spec.pairing.tags)
      : []
    ).map((t) => `@${t.handle}`.toLowerCase()),
  );
  const handles = (spec.caption.match(/@[\w.]+/g) ?? []).filter(
    (h) =>
      h.toLowerCase() !== IG_HANDLE &&
      h.toLowerCase() !== OLD_IG_HANDLE &&
      !tagged.has(h.toLowerCase()),
  );
  if (handles.length)
    out.push(
      `caption names ${handles.join(", ")}: only ${IG_HANDLE} goes in a caption`,
    );

  // A list reel is all data: its own checks (lib/reels/list-format.ts).
  if (spec.kind === "list") return [...out, ...listProblems(spec, isIcon)];
  // So is a pairing reel (lib/reels/pairing.ts).
  if (spec.kind === "pairing")
    return [...out, ...pairingProblems(spec, isIcon)];

  if (spec.kind === "countdown")
    for (const it of spec.items)
      if (
        it.kind === "event" ||
        it.when !== undefined ||
        it.where !== undefined ||
        it.asListed !== undefined
      )
        out.push(
          `#${it.n} ${it.name}: events, times and places belong in a weekend reel (drafted with --source events)`,
        );

  if (spec.kind === "weekend") {
    // The caption's own words (not its drafted event lines) never carry a
    // time, a price or "free".
    const drafted = new Set(spec.items.map(captionLine));
    const own = spec.caption
      .split("\n")
      .filter((l) => !drafted.has(l))
      .join("\n");
    if (EVENT_DATA_WORDS.test(own))
      out.push(
        `caption has a time, a price or "free" outside its event lines: those come from data`,
      );
    if (!spec.week) out.push("a weekend reel needs its week");
    else {
      const day = (n: number) =>
        new Date(Date.parse(`${spec.week}T12:00:00Z`) + n * 86_400_000)
          .toISOString()
          .slice(0, 10);
      const want = weekendLabel({ from: day(4), to: day(6) });
      if (spec.sub !== want)
        out.push(`sub must be "${want}" (the weekend's dates, from data)`);
    }
    for (const k of ["title", "hook", "end"] as const)
      if (EVENT_DATA_WORDS.test(spec[k]))
        out.push(
          `${k} has a time, a price or "free": those come from data, on the cards`,
        );
  }

  const ns = spec.items.map((i) => i.n).sort((a, b) => a - b);
  const want = spec.kind === "countdown" ? 5 : null;
  if (want && spec.items.length !== want)
    out.push(
      `a countdown has exactly ${want} items (this has ${spec.items.length})`,
    );
  if (
    spec.kind === "weekend" &&
    (spec.items.length < 3 || spec.items.length > 4)
  )
    out.push(
      `a weekend reel has 3 or 4 events (this has ${spec.items.length})`,
    );
  if (ns.some((n, i) => n !== i + 1))
    out.push(
      `items must be numbered 1..${spec.items.length} once each (got ${ns.join(", ")})`,
    );

  for (const it of spec.items) {
    const at = `#${it.n} ${it.name || "(no name)"}`;
    text(`${at}: name`, it.name, { lines: 1, chars: LIMITS.nameChars });
    const paired = it.sayKid !== undefined;
    const sayMax = {
      lines: paired ? LIMITS.sayLinesPaired : LIMITS.sayLines,
      chars: LIMITS.sayChars,
    };
    text(`${at}: say`, it.say, sayMax);
    if (paired) text(`${at}: sayKid`, it.sayKid!, sayMax);
    if (!isIcon(it.icon)) out.push(`${at}: icon "${it.icon}" isn't in the kit`);
    if (it.icon2 !== undefined && !isIcon(it.icon2))
      out.push(`${at}: icon2 "${it.icon2}" isn't in the kit`);
    // No reel's line carries a time, a price or "free" (they're data, and
    // a price never goes on screen).
    for (const [k, v] of [
      ["say", it.say],
      ["sayKid", it.sayKid ?? ""],
    ] as const)
      if (EVENT_DATA_WORDS.test(v))
        out.push(
          `${at}: ${k} has a time, a price or "free": the chips carry the time, and a price never goes on screen`,
        );
    if (spec.kind === "weekend") {
      if (!it.when?.trim())
        out.push(
          `${at}: a weekend event needs "when" (from the events data, never typed)`,
        );
      if (!it.where?.trim())
        out.push(
          `${at}: a weekend event needs "where" (from the events data, never typed)`,
        );
      if (it.kind !== "event")
        out.push(`${at}: a weekend reel's items are events (kind "event")`);
      if (it.asListed === undefined)
        out.push(
          `${at}: a weekend event needs "asListed" (its stored title; draft it with --source events)`,
        );
      else if (it.name.trim() && !nameFromTitle(it.name, it.asListed))
        out.push(
          `${at}: name "${it.name}" uses words that aren't in its title ("${it.asListed}"). Cut the title; never retitle an event`,
        );
      if (it.say.trim() && !FAMILY_WORDS.test(it.say))
        out.push(
          `${at}: say is our family talking: say "we", "our kids" or "us"`,
        );
      if (isNounList(it.say))
        out.push(
          `${at}: say reads as a list of things; say the one thing our family would go for`,
        );
      if (!spec.caption.split("\n").includes(captionLine(it)))
        out.push(
          `${at}: the caption needs its line exactly as drafted: "${captionLine(it)}"`,
        );
    }
    for (const k of ["when", "where"] as const) {
      const v = it[k];
      if (v !== undefined)
        text(`${at}: ${k}`, v, { lines: 1, chars: LIMITS.chipChars });
    }
  }
  return out;
}
