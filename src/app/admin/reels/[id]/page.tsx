import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  CopyCaption,
  LineCheck,
  PostedButton,
} from "@/components/admin/ReelParts";
import { Icon, type IconName } from "@/components/icons";
import { CrayonLoading } from "@/components/Loading";
import { PageTitle } from "@/components/PageTitle";
import { CRAYONS } from "@/lib/crayons";
import { getMe } from "@/lib/data";
import { plainTitle, showOrder } from "@/lib/reels/spec";
import { getReel, specOf } from "@/lib/reels/store";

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
  { icon: "sound_on", text: "Add the song (Instagram's music, see above)" },
  { icon: "photo", text: "Cover: Edit cover, then Add from camera roll" },
  { icon: "copy", text: "Paste the caption" },
  { icon: "pin", text: "Location: Bend, Oregon" },
  {
    icon: "eyes",
    text: "Trial Reel? Optional: shows it to non-followers first",
  },
];

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-hand text-3xl">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-full font-body text-xl font-extrabold text-white"
          style={{ background: RANK[((n - 1) % 5) + 1] }}
        >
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
 * (or say what's not true), save the video and cover, copy the caption,
 * then post it in Instagram with the song and mark it posted.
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
  const items = showOrder(spec);
  const checked = items.filter((i) => row.feedback[String(i.n)]?.ok).length;
  const fixes = items.filter(
    (i) => row.feedback[String(i.n)]?.ok === false,
  ).length;
  const posted = row.status === "posted";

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
        <p className="text-center text-sm text-ink-soft">
          {posted ? "Posted" : "Ready to post"} · version {row.version}
        </p>
      </div>

      <Step n={1} title="Watch it">
        <div className="doodle-box mx-auto w-full max-w-[22rem] overflow-hidden p-1.5">
          <video
            className="aspect-[9/16] w-full rounded-[18px] bg-paper-dark"
            src={video}
            poster={cover}
            controls
            playsInline
            preload="metadata"
          />
        </div>
      </Step>

      <Step n={2} title="Is every line true?">
        <p className="text-ink-soft">
          {fixes
            ? `${fixes} to fix. I'll rewrite ${fixes === 1 ? "it" : "them"} and send a new version.`
            : checked === items.length
              ? "All true. Let's post it!"
              : "Tap True, or Fix it and say what we actually do."}
        </p>
        <ol className="flex flex-col gap-3">
          {items.map((i) => (
            <LineCheck
              key={i.n}
              id={row.id}
              line={{
                n: i.n,
                label:
                  spec.kind === "countdown" ? `#${i.n}` : (i.when ?? `${i.n}.`),
                name: i.name,
                say: i.say,
                sayKid: i.sayKid,
                color: RANK[i.n],
                verdict: row.feedback[String(i.n)] ?? null,
              }}
            />
          ))}
        </ol>
      </Step>

      <Step n={3} title="Save the video">
        <a
          href={video}
          target="_blank"
          rel="noreferrer"
          className="crayon-btn wax w-full bg-crayon-blue text-xl text-white"
        >
          <Icon name="video" size={26} />
          Open the video
        </a>
        <p className="text-sm leading-snug text-ink-soft">
          On your iPhone: it opens full screen. Tap Share{" "}
          <Icon name="share" size={16} className="inline align-text-bottom" />,
          then <b>Save Video</b>. It lands in Photos.
        </p>
      </Step>

      <Step n={4} title="Save the cover">
        <div className="flex items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed private-store redirect, not an optimizable image */}
          <img
            src={cover}
            alt="The reel's cover"
            className="doodle-box w-28 shrink-0 rotate-[-2deg] p-1"
          />
          <p className="text-sm leading-snug text-ink-soft">
            Press and hold the cover, then <b>Save to Photos</b>. In Instagram,
            tap <b>Edit cover</b> and pick it from your camera roll. It never
            gives away #1.
          </p>
        </div>
      </Step>

      <Step n={5} title="Copy the caption">
        <div className="doodle-box-alt p-4">
          <p className="text-base leading-relaxed whitespace-pre-wrap select-all">
            {row.caption}
          </p>
        </div>
        <CopyCaption caption={row.caption} />
      </Step>

      <Step n={6} title="Pick the song">
        <p className="text-lg leading-snug">{spec.songMood}</p>
        {spec.songIdeas.length ? (
          <>
            <p className="text-sm text-ink-soft">
              Search Instagram&apos;s music for:
            </p>
            <ul className="flex flex-wrap gap-2">
              {spec.songIdeas.map((s) => (
                <li key={s} className="chip">
                  <Icon name="search" size={18} /> {s}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Step>

      <Step n={7} title="Post it">
        <ul className="doodle-box flex flex-col gap-3 p-4">
          {CHECKLIST.map((c) => (
            <li key={c.text} className="flex items-start gap-3 leading-snug">
              <Icon name={c.icon} size={26} />
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
        <PostedButton id={row.id} posted={posted} />
      </Step>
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
