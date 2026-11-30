import Link from "next/link";
import { LinkReelForm, NotThisOne } from "@/components/admin/ReelParts";
import { Icon } from "@/components/icons";
import { Cloud } from "@/components/Scribbles";
import {
  type BeatMark,
  compareReels,
  fmtCount,
  type ReelNumbers as Numbers,
  matchState,
  reelSentence,
} from "@/lib/reels/insights";
import {
  COMPARE_DAYS,
  latestInsights,
  numbersAtAge,
  postedReels,
} from "@/lib/reels/store";

/**
 * How a reel is doing on Instagram (/admin/reels/<id>): saves and shares
 * big (what parents kept and sent), a plain sentence about who saw it and
 * how far they watched (in the reel's own beats), and how it compares with
 * our other reels of its kind at the same age. Before it's matched: a
 * wait, or (after two days) "Paste its link". Reads its own data, so a
 * failure here never breaks the page.
 */

const PACIFIC = "America/Los_Angeles";
const DAY = 86_400_000;

export type ReelNumbersProps = {
  id: string;
  kind: string;
  posted: boolean;
  postedAt: Date | null;
  /** When the matched Reel went up on Instagram. */
  igPostedAt: Date | null;
  igMediaId: string | null;
  igPermalink: string | null;
  igGone: boolean;
  /** Now (the page's clock). */
  now: Date;
  /** The reel's length in seconds (its timeline) and its beats. */
  seconds: number;
  beats: BeatMark[];
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-hand text-3xl">
        <Icon name="sparkles" size={30} /> How it&apos;s doing
      </h2>
      {children}
    </section>
  );
}

function Big({
  value,
  label,
  color,
  tilt,
}: {
  value: number | null | undefined;
  label: string;
  color: string;
  tilt: string;
}) {
  return (
    <div
      className={`doodle-box flex flex-col items-center px-2 py-3 text-center ${tilt}`}
    >
      <span
        className={`font-body text-5xl leading-none font-extrabold tabular-nums ${color}`}
      >
        {fmtCount(value)}
      </span>
      <span className="mt-1 text-sm font-bold text-ink">{label}</span>
    </div>
  );
}

export async function ReelNumbers(p: ReelNumbersProps) {
  try {
    return await Numbers_(p);
  } catch (e) {
    console.error("[reels] numbers", (e as Error)?.message);
    return (
      <Shell>
        <div className="doodle-box-alt flex flex-col items-center gap-2 p-3 text-center leading-snug">
          <p>The numbers didn&apos;t load just now.</p>
          <Link
            href={`/admin/reels/${p.id}`}
            className="flex min-h-11 items-center gap-1 underline"
          >
            <Icon name="undo" size={18} /> Try again
          </Link>
        </div>
      </Shell>
    );
  }
}

async function Numbers_(p: ReelNumbersProps) {
  // Not matched to Instagram yet (or its Reel is gone).
  if (!p.igMediaId || p.igGone) {
    if (!p.posted && !p.igGone) return null;
    // The same rule as the list's chip (lib/reels/insights.ts matchState).
    const waited = ["needs-link", "gone"].includes(
      matchState(
        {
          status: p.posted ? "posted" : "ready",
          postedAt: p.postedAt,
          igMediaId: p.igMediaId,
          igGoneAt: p.igGone ? p.now : null,
        },
        p.now,
      ),
    );
    return (
      <Shell>
        {waited ? (
          <div className="doodle-box flex flex-col items-center gap-3 p-4 text-center">
            <div className="relative h-20 w-40">
              <Cloud className="absolute top-0 left-0 w-24" />
              <Icon
                name="search"
                size={52}
                className="absolute right-2 bottom-0 rotate-12"
              />
            </div>
            <p className="font-hand text-2xl leading-tight">
              {p.igGone
                ? "It's gone from Instagram."
                : "We couldn't find it on Instagram."}
            </p>
            <p className="text-sm text-ink">
              Paste the post&apos;s link below. In Instagram, tap the three dots
              on the reel, then Copy link. Its numbers show up after the next
              check (8 am or 6 pm).
            </p>
            <LinkReelForm id={p.id} />
          </div>
        ) : (
          <p className="doodle-box-alt p-3 text-center leading-snug">
            Numbers show up the day after it&apos;s on Instagram.
          </p>
        )}
      </Shell>
    );
  }

  const [mine, others] = await Promise.all([
    latestInsights([p.id]),
    postedReels(30),
  ]);
  const stats = mine.get(p.id) ?? null;
  const link = p.igPermalink ? (
    <a
      href={p.igPermalink}
      target="_blank"
      rel="noreferrer"
      className="crayon-btn wax w-full bg-crayon-pink text-xl text-white"
    >
      <Icon name="link" size={26} /> See it on Instagram
    </a>
  ) : null;
  if (!stats)
    return (
      <Shell>
        <p className="doodle-box-alt p-3 text-center leading-snug">
          Found it on Instagram! Its numbers show up after the next check (8 am
          or 6 pm).
        </p>
        {link}
        <NotThisOne id={p.id} />
      </Shell>
    );

  // Compared at the same age, with reels of the same kind only.
  // Its age counts from when the Reel went up on Instagram, else the tap.
  const since = p.igPostedAt ?? p.postedAt ?? null;
  const comparableAt = since
    ? new Date(since.getTime() + COMPARE_DAYS * DAY)
    : null;
  const sameKind = others
    .filter((r) => r.id !== p.id && r.kind === p.kind)
    .map((r) => r.id);
  const atAge = await numbersAtAge([p.id, ...sameKind]);
  const mineAtAge = atAge.get(p.id);
  const context = mineAtAge
    ? compareReels(
        mineAtAge,
        sameKind.flatMap((id) => (atAge.has(id) ? [atAge.get(id)!] : [])),
      )
    : null;
  const tooEarly =
    !mineAtAge && comparableAt && comparableAt > p.now
      ? `Too early to compare. Check back ${comparableAt.toLocaleDateString(
          "en-US",
          { weekday: "long", timeZone: PACIFIC },
        )}.`
      : null;
  const best = context === "Best first week yet!";
  // Average watch of our other reels of this kind, for one comparison.
  const pastWatch = others
    .filter((r) => r.id !== p.id && r.kind === p.kind)
    .flatMap((r) => {
      const w = r.stats?.metrics.ig_reels_avg_watch_time;
      return w == null ? [] : [w];
    });

  const n: Numbers = stats.metrics;
  const sentence = reelSentence(n, p.seconds, p.beats, pastWatch);
  const small = [
    { label: "comments", value: n.comments },
    { label: "likes", value: n.likes },
  ];
  const shown = small.filter((s) => s.value != null);
  const missing =
    shown.length < small.length ||
    n.saved == null ||
    n.shares == null ||
    n.reach == null;
  return (
    <Shell>
      {context && mineAtAge ? (
        <p
          className={`chip self-start text-base leading-snug font-bold ${best ? "bg-crayon-yellow" : ""}`}
        >
          {best ? <Icon name="star" size={18} /> : null}
          {context}
        </p>
      ) : tooEarly ? (
        <p className="flex items-center gap-1.5 text-sm text-ink-soft">
          <Icon name="calendar" size={18} /> {tooEarly}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Big
          value={n.saved}
          label="Saves so far"
          color="text-crayon-green"
          tilt="-rotate-1"
        />
        <Big
          value={n.shares}
          label="Shares so far"
          color="text-crayon-blue"
          tilt="rotate-1"
        />
      </div>
      {context && mineAtAge ? (
        <p className="-mt-1 text-sm text-ink-soft">
          In its first 7 days: {fmtCount(mineAtAge.saved)} saves,{" "}
          {fmtCount(mineAtAge.shares)} shares.
        </p>
      ) : null}
      {sentence ? <p className="text-lg leading-snug">{sentence}</p> : null}
      {shown.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
          {shown.map((s) => (
            <li key={s.label}>
              <span className="font-bold tabular-nums">
                {fmtCount(s.value)}
              </span>{" "}
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-ink-soft">
        So far, as of{" "}
        {stats.fetchedAt.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: PACIFIC,
        })}
        .{missing ? " Instagram didn't share some of these." : ""}
      </p>
      {link}
      <NotThisOne id={p.id} />
    </Shell>
  );
}
