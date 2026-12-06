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
import { dayChip, listLine } from "@/lib/reels/list-format";
import { pairingLine } from "@/lib/reels/pairing";
import { feedbackAllowed } from "@/lib/reels/package";
import { reelName, showOrder } from "@/lib/reels/spec";
import { ReelNumbers } from "@/components/admin/ReelNumbers";
import { postPanel } from "@/lib/reels/admin-data";
import { reelsState } from "@/lib/social/settings";
import {
  ReelChip,
  ReelPostActions,
  ReelsModeControl,
} from "@/components/admin/ReelsControl";
import { getReel, reelPostsById, specOf } from "@/lib/reels/store";
import { beatMarks } from "@/lib/reels/timeline";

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
  const now = new Date();
  const today = (d: Date) =>
    d.toLocaleDateString("en-CA", { timeZone: PACIFIC });
  // The big "Posted!" is for the day it went up; after that, a chip.
  const justPosted =
    posted && !!row.postedAt && today(row.postedAt) === today(now);
  // "This week's" only while it's the reel for now (its week, or the week
  // before it starts); an older one is just "Our reel".
  const weekEnds = Date.parse(`${row.week}T12:00:00Z`) + 7 * 86_400_000;
  const current = weekEnds > now.getTime();
  // The reel's beats in seconds, so watch time reads as "until #4".
  const { seconds, beats } = beatMarks(spec);
  const numbers = (
    <Suspense
      fallback={<p className="text-center text-sm text-ink-soft">Counting…</p>}
    >
      <ReelNumbers
        id={row.id}
        posted={posted}
        postedAt={row.postedAt}
        igPostedAt={row.igPostedAt}
        igMediaId={row.igMediaId}
        igPermalink={row.igPermalink}
        igGone={!!row.igGoneAt}
        now={now}
        kind={spec.kind}
        seconds={seconds}
        beats={beats}
      />
    </Suspense>
  );
  // An automatic reel posts itself: its Instagram post's state, not the
  // grab-and-post steps or the Posted toggle.
  const autoPost = row.auto
    ? ((await reelPostsById([row.id])).get(row.id) ?? null)
    : null;
  const reelMode = row.auto ? await reelsState() : null;
  const auto =
    row.auto && reelMode
      ? postPanel({
          post: autoPost,
          reelStatus: row.status,
          week: row.week,
          mode: reelMode.effective,
          now,
          kind: spec.kind === "pairing" ? "pairing" : "list",
        })
      : null;
  const autoState =
    auto && reelMode ? (
      <section className="doodle-box flex flex-col gap-3 p-4">
        <h2 className="flex flex-wrap items-center gap-2 font-hand text-3xl">
          <Icon name="stamp" size={32} /> It posts itself
        </h2>
        <p className="flex flex-wrap items-center gap-2">
          <ReelChip chip={auto.chip} />
        </p>
        {auto.song ? <p className="text-base">{auto.song}</p> : null}
        {autoPost ? (
          <ReelPostActions
            postId={autoPost.id}
            action={auto.action}
            kind={spec.kind === "pairing" ? "pairing" : "list"}
          />
        ) : null}
        {row.igPermalink ? (
          <a
            href={row.igPermalink}
            className="crayon-btn wax w-full bg-crayon-pink text-xl text-white"
          >
            <Icon name="camera" size={26} /> See it on Instagram
          </a>
        ) : null}
        <Fold label="Change how reels post">
          <ReelsModeControl {...reelMode} />
        </Fold>
        {autoPost?.reason || auto.containers.length ? (
          <Fold label="The details">
            <div className="flex flex-col gap-2 text-sm text-ink-soft">
              {autoPost?.reason ? <p>{autoPost.reason}</p> : null}
              {auto.containers.length ? (
                <p className="break-all">
                  Instagram container{auto.containers.length > 1 ? "s" : ""}:{" "}
                  {auto.containers.join(", ")}
                </p>
              ) : null}
            </div>
          </Fold>
        ) : null}
      </section>
    ) : null;
  const rewrote = new Set(row.rewrote);
  // A list reel has no lines to check: its events, read-only, instead.
  const checksLines = feedbackAllowed(spec);
  const lines: Line[] = (checksLines ? showOrder(spec) : [])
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
  const listDays = [
    ...new Set(spec.items.map((i) => i.days?.[0] ?? "").filter(Boolean)),
  ].sort();
  const check =
    spec.kind === "pairing" ? (
      <Step n={2} title="What's on it">
        <p className="text-sm text-ink-soft">
          Every word is from the park pairings carousel, so there are no lines
          to check. If it can&apos;t go out, the carousel goes instead.
        </p>
        <ol className="doodle-box flex flex-col gap-2 p-4 leading-snug">
          {[...spec.items]
            .sort((a, b) => a.n - b.n)
            .map((i) => (
              <li key={i.n}>
                {pairingLine(i)}
                {i.pair ? (
                  <span className="block text-sm text-ink-soft">
                    {i.pair.label}: {i.pair.trait}
                  </span>
                ) : null}
              </li>
            ))}
        </ol>
      </Step>
    ) : !checksLines ? (
      <Step n={2} title="What's on it">
        <p className="text-sm text-ink-soft">
          Every word is from the events data, so there are no lines to check.
        </p>
        <div className="doodle-box flex flex-col gap-4 p-4">
          {listDays.map((day) => (
            <section key={day} className="flex flex-col gap-1">
              <h3 className="font-hand text-2xl">{dayChip(day)}</h3>
              <ul className="flex flex-col gap-1.5 leading-snug">
                {spec.items
                  .filter((i) => i.days?.[0] === day)
                  .sort((a, b) => a.n - b.n)
                  .map((i) => (
                    <li key={i.n}>{listLine(i)}</li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      </Step>
    ) : (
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
          help={`Tap Share, then Save Image. In Instagram: Edit cover, then Add from camera roll.${spec.kind === "countdown" ? " It never gives away #1." : ""}`}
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
          lead={current ? "This week's" : "Our"}
          accent="reel"
          color="red"
          underline="yellow"
          subtitle={reelName(spec)}
        />
        <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-ink-soft">
          {posted && row.postedAt ? null : (
            <span>Week of {dayLabel(row.week)}</span>
          )}
          {posted && row.postedAt ? (
            <span className="inline-flex items-center gap-1 rounded-full border-2 border-crayon-green px-2.5 py-0.5 text-base font-bold text-crayon-green">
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
          {justPosted ? (
            <section className="doodle-box flex flex-col items-center gap-3 p-5 text-center">
              <Icon name="stamp" size={64} className="animate-float" />
              <h2 className="font-hand text-4xl">Posted! High five.</h2>
              <p className="text-ink-soft">
                Next reel lands {nextThursday(now)}.
              </p>
              <Link
                href="/admin/reels"
                className="crayon-btn wax w-full bg-crayon-yellow text-xl"
              >
                <Icon name="video" size={26} /> All reels
              </Link>
            </section>
          ) : null}
          {autoState}
          {numbers}
          <Fold label="Everything for this reel">
            {watch}
            {check}
            {grab}
            {row.auto ? null : <PostedButton id={row.id} posted />}
          </Fold>
        </>
      ) : row.auto ? (
        <>
          {autoState}
          {watch}
          {check}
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
