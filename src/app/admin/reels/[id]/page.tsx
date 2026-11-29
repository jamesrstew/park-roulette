import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import {
  CopyButton,
  Fold,
  HangTight,
  type Line,
  LineChecks,
  PostedButton,
  SaveFile,
} from "@/components/admin/ReelParts";
import { Icon, type IconName } from "@/components/icons";
import { CrayonLoading } from "@/components/Loading";
import { PageTitle } from "@/components/PageTitle";
import { CRAYONS } from "@/lib/crayons";
import { getMe } from "@/lib/data";
import { plainTitle, showOrder } from "@/lib/reels/spec";
import { shownNumbers } from "@/lib/reels/insights";
import {
  getReel,
  latestInsights,
  type ReelStats,
  specOf,
} from "@/lib/reels/store";

export const metadata: Metadata = {
  title: "Reel",
  robots: { index: false, follow: false },
};

/** Rank colors, as in the reel itself (scripts/reels/frame.html). */
const RANK: Record<number, string> = {
  1: CRAYONS.red,
  2: CRAYONS.blue,
  3: CRAYONS.green,
  4: CRAYONS.purple,
  5: CRAYONS.orange,
};

const CHECKLIST: { icon: IconName; text: string }[] = [
  { icon: "sound_on", text: "Add the song (search the ideas above)" },
  { icon: "pin", text: "Location: Bend, Oregon" },
  {
    icon: "eyes",
    text: "Optional: make it a Trial Reel, so new people see it first",
  },
];

const PACIFIC = "America/Los_Angeles";

/** "November 30" for a YYYY-MM-DD day. */
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

/** "Thursday, December 3": the next Thursday in Bend (a week out on a Thursday). */
function nextThursday(now: Date): string {
  const wd = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: PACIFIC,
  }).format(now);
  const i = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
  const ahead = (4 - i + 7) % 7 || 7;
  return new Date(now.getTime() + ahead * 86_400_000).toLocaleDateString(
    "en-US",
    { weekday: "long", month: "long", day: "numeric", timeZone: PACIFIC },
  );
}

/** Rotations for the number tiles, so the grid looks stuck on by hand. */
const TILT = ["-rotate-1", "rotate-1", "rotate-[0.5deg]", "-rotate-[0.5deg]"];

/**
 * How the posted reel is doing on Instagram: its newest numbers (the
 * daily reels run reads them, scripts/reels/insights.mts), small and
 * readable on a phone.
 */
function ReelNumbers({
  stats,
  permalink,
}: {
  stats: ReelStats | null;
  permalink: string | null;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-hand text-3xl">
        <Icon name="sparkles" size={30} /> How it&apos;s doing
      </h2>
      {stats ? (
        <>
          <ul className="grid grid-cols-3 gap-2">
            {shownNumbers(stats.metrics).map((s, i) => (
              <li
                key={s.key}
                className={`doodle-box-alt flex flex-col items-center px-1 py-2 text-center ${TILT[i % TILT.length]}`}
              >
                <span className="font-body text-2xl leading-none font-extrabold tabular-nums">
                  {s.value}
                </span>
                <span className="mt-1 text-xs text-ink-soft">{s.label}</span>
              </li>
            ))}
          </ul>
          <p className="text-center text-sm text-ink-soft">
            So far, as of{" "}
            {stats.fetchedAt.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              timeZone: PACIFIC,
            })}
            . Saves and shares are the ones to watch.
          </p>
        </>
      ) : (
        <p className="doodle-box-alt p-3 text-center leading-snug">
          {permalink
            ? "Its numbers show up after the next daily check."
            : "Numbers show up the day after it's on Instagram."}
        </p>
      )}
      {permalink ? (
        <a
          href={permalink}
          target="_blank"
          rel="noreferrer"
          className="crayon-btn wax w-full bg-crayon-pink text-xl text-white"
        >
          <Icon name="link" size={26} /> See it on Instagram
        </a>
      ) : null}
    </section>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-hand text-3xl">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink pt-0.5 font-hand text-2xl text-paper">
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * James's page for one reel (admins only): watch it, check every line
 * (or say what's not true), grab the video, cover and caption, then post
 * it in Instagram with the song and mark it posted. While a line is
 * flagged, the grab-and-post steps wait for the fixed version.
 */
async function Reel({ params }: { params: Promise<{ id: string }> }) {
  const me = await getMe();
  if (!me?.isAdmin || !me.trusted) notFound();
  const { id } = await params;
  const row = await getReel(id);
  const spec = row && specOf(row);
  if (!row || !spec) notFound();

  const v = `?v=${row.version}`;
  const video = `/admin/reels/${row.id}/video${v}`;
  const cover = `/admin/reels/${row.id}/cover${v}`;
  // What James's phone saves it as: the stored file's own name.
  const file = (p: string) => p.split("/").pop()!;
  const posted = row.status === "posted";
  const stats = posted
    ? ((await latestInsights([row.id])).get(row.id) ?? null)
    : null;
  const rewrote = new Set(row.rewrote);
  const lines: Line[] = showOrder(spec)
    .map((i) => ({
      n: i.n,
      label: spec.kind === "countdown" ? `#${i.n}` : (i.when ?? `${i.n}.`),
      name: i.name,
      say: i.say,
      sayKid: i.sayKid,
      color: RANK[i.n],
      isNew: rewrote.has(i.n),
      verdict: row.feedback[String(i.n)] ?? null,
    }))
    // New lines first: they're the ones to look at.
    .sort((a, b) => Number(b.isNew) - Number(a.isNew));
  const flagged = lines.some((l) => l.verdict?.ok === false);
  const versionLabel =
    row.version > 1
      ? `Version ${row.version}${row.rewrote.length ? ", with your fixes" : ""}`
      : null;

  const watch = (
    <Step n={1} title="Watch it">
      <div className="doodle-box mx-auto w-fit max-w-full overflow-hidden p-1.5">
        <video
          className="aspect-[9/16] max-h-[60svh] w-auto max-w-full rounded-[18px] bg-paper-dark"
          src={video}
          poster={cover}
          controls
          playsInline
          preload="metadata"
        />
      </div>
    </Step>
  );
  const check = (
    <Step n={2} title={posted ? "The lines" : "Is every line true?"}>
      <LineChecks
        id={row.id}
        version={row.version}
        lines={lines}
        readOnly={posted}
      />
    </Step>
  );
  const grab = (
    <>
      <Step n={3} title="Grab it">
        <SaveFile
          src={video}
          filename={file(row.videoPath)}
          type="video/mp4"
          label="Save video"
          color="blue"
          help="Tap Share, then Save Video. No Save Video? Tap Save to Files, then save it from Files to Photos."
        />
        <SaveFile
          src={cover}
          filename={file(row.coverPath)}
          type="image/png"
          label="Save cover"
          color="purple"
          thumb={cover}
          help="Tap Share, then Save Image. In Instagram: Edit cover, then Add from camera roll. It never gives away #1."
        />
        <CopyButton
          text={row.caption}
          label="Copy caption"
          copied="Copied! Paste it in Instagram"
          ms={2500}
          className="crayon-btn wax w-full bg-crayon-yellow text-xl"
        />
        <details className="doodle-box-alt p-3">
          <summary className="min-h-11 cursor-pointer content-center font-hand text-xl">
            See the caption
          </summary>
          <p className="mt-2 text-base leading-relaxed whitespace-pre-wrap">
            {row.caption}
          </p>
        </details>
      </Step>

      <Step n={4} title="Pick the song">
        <p className="text-lg leading-snug">{spec.songMood}</p>
        {spec.songIdeas.length ? (
          <>
            <p className="text-sm text-ink-soft">
              Tap one to copy it, then search Instagram&apos;s music:
            </p>
            <div className="flex flex-wrap gap-2">
              {spec.songIdeas.map((s) => (
                <CopyButton
                  key={s}
                  text={s}
                  label={s}
                  icon="search"
                  className="chip min-h-11"
                />
              ))}
            </div>
          </>
        ) : null}
      </Step>
    </>
  );
  const post = (
    <>
      <Step n={5} title="Post it">
        <ul className="doodle-box flex flex-col gap-3 p-4">
          {CHECKLIST.map((c) => (
            <li key={c.text} className="flex items-start gap-3 leading-snug">
              <Icon name={c.icon} size={26} />
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
        <a
          // The camera opens Instagram's composer (Reel, then the camera
          // roll); "library" wants an asset path we don't have.
          href="instagram://camera"
          className="crayon-btn wax w-full bg-crayon-pink text-xl text-white"
        >
          <Icon name="camera" size={26} />
          Open Instagram
        </a>
        <PostedButton id={row.id} posted={false} />
      </Step>
    </>
  );

  return (
    <div className="flex flex-col gap-10 pb-32">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/reels"
          className="flex min-h-11 items-center gap-1 self-start text-sm underline"
        >
          <Icon name="arrow_left" size={18} /> All reels
        </Link>
        <PageTitle
          lead="This week's"
          accent="reel"
          color="red"
          underline="yellow"
          subtitle={plainTitle(spec.title).replace(/\n/g, " ")}
        />
        <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-ink-soft">
          <span>Week of {dayLabel(row.week)}</span>
          {posted && row.postedAt ? (
            <span className="chip bg-crayon-green text-base text-white">
              <Icon name="stamp" size={16} /> Posted{" "}
              {row.postedAt.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: PACIFIC,
              })}
            </span>
          ) : null}
          {versionLabel && !posted ? (
            <span className="font-bold text-ink">{versionLabel}</span>
          ) : null}
        </p>
      </div>

      {posted ? (
        <>
          <section className="doodle-box flex flex-col items-center gap-3 p-5 text-center">
            <Icon name="stamp" size={64} className="animate-float" />
            <h2 className="font-hand text-4xl">Posted! High five.</h2>
            <p className="text-ink-soft">
              Next reel lands {nextThursday(new Date())}.
            </p>
            <Link
              href="/admin/reels"
              className="crayon-btn wax w-full bg-crayon-yellow text-xl"
            >
              <Icon name="video" size={26} /> All reels
            </Link>
            <PostedButton id={row.id} posted />
          </section>
          <ReelNumbers stats={stats} permalink={row.igPermalink} />
          <Fold label="Everything for this reel">
            {watch}
            {check}
            {grab}
          </Fold>
        </>
      ) : (
        <>
          {watch}
          {check}
          {flagged ? (
            <HangTight
              nextVersion={row.version + 1}
              fixes={lines.filter((l) => l.verdict?.ok === false).length}
            >
              {grab}
              {post}
            </HangTight>
          ) : (
            <>
              {grab}
              {post}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function ReelPage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<CrayonLoading label="Rolling the film…" />}>
      <Reel {...props} />
    </Suspense>
  );
}
