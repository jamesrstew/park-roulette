import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { CrayonLoading } from "@/components/Loading";
import { PageTitle } from "@/components/PageTitle";
import { Cloud, Pines } from "@/components/Scribbles";
import { CRAYONS } from "@/lib/crayons";
import { getMe } from "@/lib/data";
import { reelName } from "@/lib/reels/spec";
import { fmtCount, keepScore, matchState } from "@/lib/reels/insights";
import { reelsPanel } from "@/lib/reels/admin-data";
import { reelChip } from "@/lib/reels/post-status";
import { isAutoKind, reelSlot } from "@/lib/reels/autopost";
import {
  ReelsModeControl,
  ReelsThisWeek,
} from "@/components/admin/ReelsControl";
import {
  latestInsights,
  listReels,
  numbersAtAge,
  reelPostsById,
  specOf,
} from "@/lib/reels/store";

export const metadata: Metadata = {
  title: "Reels",
  robots: { index: false, follow: false },
};

const STATUS = {
  draft: { label: "Being made", color: CRAYONS.purple },
  ready: { label: "Ready to post", color: CRAYONS.blue },
  posted: { label: "Posted", color: CRAYONS.green },
} as const;
const FIX = { label: "Needs a fix", color: CRAYONS.orange };

/** "November 30" (a Monday, YYYY-MM-DD). */
const weekLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

function StatusChip({ s }: { s: { label: string; color: string } }) {
  return (
    <span
      className="shrink-0 rounded-full border-2 px-2.5 py-0.5 font-hand text-sm"
      style={{ borderColor: s.color, color: s.color }}
    >
      {s.label}
    </span>
  );
}

/** An automatic reel's kind (its post's slot), the list reel by default. */
const autoKind = (k: unknown) => (isAutoKind(k) ? k : "list");

/** Every reel made for @park_roulette, newest first (admins only). */
async function Reels() {
  const me = await getMe();
  if (!me?.isAdmin || !me.trusted) notFound();
  const [listed, panel] = await Promise.all([listReels(), reelsPanel()]);
  // An automatic reel's state is its Instagram post's (lib/reels/autopost.ts).
  const posts = await reelPostsById(
    listed.filter((r) => r.auto).map((r) => r.id),
  );
  const at = new Date();
  const rows = listed.map((r) => {
    const spec = specOf(r);
    const fixes =
      r.status === "posted" || r.auto
        ? 0
        : Object.values(r.feedback).filter((f) => !f.ok).length;
    return {
      ...r,
      // A weekend reel's title is the same every week: its dates say which.
      title: spec ? reelName(spec) : r.topic,
      fixes,
      chip: r.auto
        ? reelChip({
            reelStatus: r.status,
            post: posts.get(r.id) ?? null,
            mode: panel.state.effective,
            slotDate: reelSlot(r.week, autoKind(spec?.kind)).slotDate,
            now: at,
            kind: autoKind(spec?.kind),
          })
        : fixes
          ? FIX
          : STATUS[r.status],
      kind: spec?.kind ?? "countdown",
      // A top 5's #1, for its row.
      top:
        spec?.kind === "countdown"
          ? (spec.items.find((it) => it.n === 1)?.name ?? null)
          : null,
    };
  });
  // A title more than one row shares (a top 5 we make again): those rows
  // lead with their date.
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.title, (seen.get(r.title) ?? 0) + 1);
  const dateOf = (r: (typeof rows)[number]) =>
    r.status === "posted" && r.postedAt
      ? r.postedAt.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "America/Los_Angeles",
        })
      : `Week of ${weekLabel(r.week)}`;
  // The one to post now: the newest that isn't posted (an automatic reel
  // posts itself, so it's never James's to post).
  const current = rows.find((r) => r.status !== "posted" && !r.auto);
  const rest = rows.filter((r) => r !== current);
  // Posted reels show their saves and shares (lib/reels/insights.ts).
  // The best of each kind gets a star, judged at the same age (a week
  // after posting) among at least two reels of that kind.
  const posted = rest.filter((r) => r.status === "posted");
  const [stats, atAge] = await Promise.all([
    latestInsights(posted.map((r) => r.id)),
    numbersAtAge(posted.map((r) => r.id)),
  ]);
  const bestIds = new Set<string>();
  for (const kind of new Set(posted.map((r) => r.kind))) {
    const scored = posted
      .filter((r) => r.kind === kind && atAge.has(r.id))
      .map((r) => ({ id: r.id, score: keepScore(atAge.get(r.id)!) }));
    if (scored.length < 2) continue;
    const top = scored.reduce((a, b) => (b.score > a.score ? b : a));
    if (top.score > 0) bestIds.add(top.id);
  }
  const now = new Date();
  const kept = (id: string) => {
    const n = stats.get(id)?.metrics;
    if (!n) return "Numbers by tomorrow";
    const one = (v: number | null | undefined, word: string) =>
      `${fmtCount(v)} ${v === 1 ? word : `${word}s`}`;
    return `${one(n.saved, "save")} · ${one(n.shares, "share")}`;
  };

  return (
    <div className="flex flex-col gap-8 pb-32">
      <Link
        href="/admin"
        className="-mb-6 flex min-h-11 items-center gap-1 self-start text-sm underline"
      >
        <Icon name="arrow_left" size={18} /> Admin
      </Link>
      <PageTitle
        lead="Our"
        accent="reels"
        color="blue"
        underline="pink"
        subtitle="A list every Thursday, pairings every other Wednesday."
      />

      <section className="doodle-box flex flex-col gap-4 p-4">
        <ReelsModeControl {...panel.state} />
        <ReelsThisWeek list={panel.thisWeek} pairing={panel.pairing} />
      </section>

      {current ? (
        <section className="doodle-box flex rotate-[-0.6deg] flex-col gap-3 p-4">
          <div className="flex items-start gap-3">
            <Icon name="video" size={44} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="font-hand text-3xl leading-tight text-balance">
                {current.title}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                Week of {weekLabel(current.week)}
                <StatusChip s={current.chip} />
              </p>
            </div>
          </div>
          <Link
            href={`/admin/reels/${current.id}`}
            className="crayon-btn wax w-full bg-crayon-yellow text-xl"
          >
            <Icon name={current.fixes ? "pencil" : "stamp"} size={26} />
            {current.fixes ? "See your notes" : "Let's post it!"}
          </Link>
        </section>
      ) : null}

      {rest.length ? (
        <ul className="flex flex-col gap-3">
          {rest.map((r, i) => (
            <li key={r.id}>
              <Link
                href={`/admin/reels/${r.id}`}
                className={`doodle-box flex min-h-16 items-center gap-3 p-3 ${i % 2 ? "rotate-[0.6deg]" : "rotate-[-0.6deg]"}`}
              >
                {/* Its cover, through the signed file route (never a Blob
                    URL), as a background: a cover that can't load leaves
                    the paper fill, never a broken-image icon. */}
                <span
                  aria-hidden
                  className="relative grid h-[78px] w-11 shrink-0 place-items-center overflow-hidden rounded-md border-2 border-ink bg-paper-dark"
                >
                  <Icon name="video" size={22} />
                  <span
                    className="absolute inset-0 bg-cover bg-center"
                    style={{
                      backgroundImage: `url(/admin/reels/${r.id}/cover?v=${r.version})`,
                    }}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  {(seen.get(r.title) ?? 0) > 1 ? (
                    <span className="font-hand text-xl leading-tight text-ink">
                      {dateOf(r)}
                    </span>
                  ) : null}
                  <span className="font-hand text-2xl leading-tight text-balance">
                    {r.title}
                  </span>
                  <span className="text-sm text-ink-soft">
                    {r.kind === "weekend"
                      ? "Weekend"
                      : r.kind === "list"
                        ? "List"
                        : r.kind === "pairing"
                          ? "Pairings"
                          : "Top 5"}{" "}
                    ·{" "}
                    {r.status === "posted" && r.postedAt
                      ? `Posted ${r.postedAt.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          timeZone: "America/Los_Angeles",
                        })}`
                      : `Week of ${weekLabel(r.week)}`}
                  </span>
                  {r.auto && r.status !== "posted" ? (
                    // An automatic reel's chip sits under its title: it
                    // says more ("Posts Thu, Dec 3, 7:45 pm").
                    <span className="mt-1">
                      <StatusChip s={r.chip} />
                    </span>
                  ) : null}
                  {r.top && r.status === "posted" ? (
                    <span className="text-sm text-ink">#1: {r.top}</span>
                  ) : null}
                  {bestIds.has(r.id) && atAge.get(r.id) ? (
                    <span className="flex items-center gap-1 text-sm font-bold text-ink">
                      <Icon name="star" size={18} /> Best first week:{" "}
                      {fmtCount(atAge.get(r.id)!.saved)} saves,{" "}
                      {fmtCount(atAge.get(r.id)!.shares)} shares
                    </span>
                  ) : null}
                  {r.status === "posted" &&
                  ["needs-link", "gone"].includes(matchState(r, now)) ? (
                    <span className="self-start rounded-full border-2 border-ink bg-crayon-orange px-2.5 py-0.5 text-sm font-bold text-ink">
                      {matchState(r, now) === "gone"
                        ? "It's gone from Instagram"
                        : "Needs its link"}
                    </span>
                  ) : r.status === "posted" ? (
                    <span className="text-sm font-bold text-ink">
                      {kept(r.id)}
                      {stats.has(r.id) ? (
                        <span className="font-normal text-ink-soft">
                          {" "}
                          so far
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </span>
                {r.status === "posted" || r.auto ? null : (
                  <StatusChip s={r.chip} />
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {!rows.length ? (
        <div className="flex flex-col items-center gap-4 pt-4 text-center">
          <div className="relative h-36 w-60">
            <Cloud className="absolute top-0 left-4 w-24 animate-float" />
            <Icon
              name="video"
              size={72}
              className="absolute top-4 right-6 rotate-12"
            />
            <Pines className="absolute bottom-0 left-0 w-3/4" />
          </div>
          <h2 className="font-hand text-3xl">No reels yet!</h2>
          <p className="max-w-xs text-ink-soft">
            A new one shows up every week. We&apos;ll email you when it&apos;s
            ready.
          </p>
          <Link href="/admin" className="crayon-btn wax bg-crayon-yellow">
            <Icon name="home" size={26} /> Back to admin
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export default function ReelsPage() {
  return (
    <Suspense fallback={<CrayonLoading label="Finding the reels…" />}>
      <Reels />
    </Suspense>
  );
}
