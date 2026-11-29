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
import { plainTitle } from "@/lib/reels/spec";
import { fmtCount } from "@/lib/reels/insights";
import { latestInsights, listReels, specOf } from "@/lib/reels/store";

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

/** Every reel made for @park_roulette, newest first (admins only). */
async function Reels() {
  const me = await getMe();
  if (!me?.isAdmin || !me.trusted) notFound();
  const rows = (await listReels()).map((r) => {
    const spec = specOf(r);
    const fixes =
      r.status === "posted"
        ? 0
        : Object.values(r.feedback).filter((f) => !f.ok).length;
    return {
      ...r,
      title: spec ? plainTitle(spec.title).replace(/\n/g, " ") : r.topic,
      fixes,
      chip: fixes ? FIX : STATUS[r.status],
    };
  });
  // The one to post now: the newest that isn't posted.
  const current = rows.find((r) => r.status !== "posted");
  const rest = rows.filter((r) => r !== current);
  // Posted reels show their views (lib/reels/insights.ts), once read.
  const stats = await latestInsights(
    rest.filter((r) => r.status === "posted").map((r) => r.id),
  );
  const views = (id: string) => {
    const n = stats.get(id)?.metrics.views;
    return n == null ? null : ` · ${fmtCount(n)} ${n === 1 ? "view" : "views"}`;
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
        subtitle="One a week, ready to post"
      />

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
                <Icon
                  name={r.status === "posted" ? "stamp" : "video"}
                  size={34}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-hand text-2xl leading-tight text-balance">
                    {r.title}
                  </span>
                  <span className="text-sm text-ink-soft">
                    Week of {weekLabel(r.week)}
                    {views(r.id)}
                  </span>
                </span>
                <StatusChip s={r.chip} />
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
