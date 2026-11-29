import { LinkReelForm, NotThisOne } from "@/components/admin/ReelParts";
import { Icon } from "@/components/icons";
import { Cloud } from "@/components/Scribbles";
import {
  fmtCount,
  type ReelNumbers as Numbers,
  reelSummary,
} from "@/lib/reels/insights";
import { latestInsights, postedReels } from "@/lib/reels/store";

/**
 * How a reel is doing on Instagram (/admin/reels/<id>): saves and shares
 * big (what parents kept and sent), one plain sentence about who watched
 * and for how long, how it compares with our other reels, then the rest
 * small. Before it's matched: a wait, or (after two days) "Paste its
 * link". Reads its own data, so a failure here never breaks the page.
 */

const PACIFIC = "America/Los_Angeles";
const DAY = 86_400_000;

export type ReelNumbersProps = {
  id: string;
  posted: boolean;
  postedAt: Date | null;
  igMediaId: string | null;
  igPermalink: string | null;
  igGone: boolean;
  /** Now (the page's clock). */
  now: Date;
  /** The reel's length in seconds (its timeline). */
  seconds: number;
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
        <p className="doodle-box-alt p-3 text-center leading-snug">
          The numbers didn&apos;t load just now. They&apos;ll be here next time.
        </p>
      </Shell>
    );
  }
}

async function Numbers_(p: ReelNumbersProps) {
  // Not matched to Instagram yet.
  if (!p.igMediaId || p.igGone) {
    if (!p.posted && !p.igGone) return null;
    const waited =
      p.igGone ||
      (!!p.postedAt && p.now.getTime() - p.postedAt.getTime() > 2 * DAY);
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
            <p className="text-sm text-ink-soft">
              Paste the post&apos;s link and its numbers start tomorrow.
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
          Found it on Instagram! Its numbers show up after the next daily check.
        </p>
        {link}
        <NotThisOne id={p.id} />
      </Shell>
    );

  const n: Numbers = stats.metrics;
  const past = others
    .filter((r) => r.id !== p.id && r.stats)
    .map((r) => r.stats!.metrics);
  const { sentence, context } = reelSummary(n, p.seconds, past);
  const small = [
    { label: "Views", value: n.views, fmt: fmtCount },
    { label: "Comments", value: n.comments, fmt: fmtCount },
    { label: "Likes", value: n.likes, fmt: fmtCount },
  ];
  const shown = small.filter((s) => s.value != null);
  const hidden = small.length - shown.length;
  return (
    <Shell>
      {context ? (
        <p className="chip self-start bg-crayon-yellow text-base font-bold">
          {context === "Best yet!" ? <Icon name="star" size={18} /> : null}
          {context}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Big
          value={n.saved}
          label="Saves"
          color="text-crayon-green"
          tilt="-rotate-1"
        />
        <Big
          value={n.shares}
          label="Shares"
          color="text-crayon-blue"
          tilt="rotate-1"
        />
      </div>
      {sentence ? <p className="text-lg leading-snug">{sentence}</p> : null}
      {shown.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink">
          {shown.map((s) => (
            <li key={s.label}>
              <span className="font-bold tabular-nums">{s.fmt(s.value)}</span>{" "}
              {s.label.toLowerCase()}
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
        .{hidden ? " Instagram didn't share the rest." : ""}
      </p>
      {link}
      <NotThisOne id={p.id} />
    </Shell>
  );
}
