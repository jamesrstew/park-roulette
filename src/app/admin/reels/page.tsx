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
import { listReels, specOf } from "@/lib/reels/store";

export const metadata: Metadata = {
  title: "Reels",
  robots: { index: false, follow: false },
};

const STATUS = {
  draft: { label: "Draft", color: CRAYONS.purple },
  ready: { label: "Ready to post", color: CRAYONS.orange },
  posted: { label: "Posted", color: CRAYONS.green },
} as const;

/** "November 30" (a Monday, YYYY-MM-DD). */
const weekLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

/** Every reel made for @park_roulette, newest first (admins only). */
async function Reels() {
  const me = await getMe();
  if (!me?.isAdmin || !me.trusted) notFound();
  const rows = await listReels();

  return (
    <div className="flex flex-col gap-8 pb-32">
      <PageTitle
        lead="Our"
        accent="reels"
        color="blue"
        underline="pink"
        subtitle="One a week, ready to post"
      />
      {rows.length ? (
        <ul className="flex flex-col gap-3">
          {rows.map((r, i) => {
            const spec = specOf(r);
            const fixes = Object.values(r.feedback).filter((f) => !f.ok).length;
            const s = STATUS[r.status];
            return (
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
                      {spec
                        ? plainTitle(spec.title).replace(/\n/g, " ")
                        : r.topic}
                    </span>
                    <span className="text-sm text-ink-soft">
                      Week of {weekLabel(r.week)} · v{r.version}
                      {fixes ? ` · ${fixes} to fix` : ""}
                    </span>
                  </span>
                  <span
                    className="shrink-0 rounded-full border-2 px-2 py-0.5 text-xs font-bold"
                    style={{ borderColor: s.color, color: s.color }}
                  >
                    {s.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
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
            The weekly run drafts one, renders it and emails you the link. To
            make one now, run <code>/reel-week</code> in Claude Code.
          </p>
          <Link href="/admin" className="crayon-btn wax bg-crayon-yellow">
            <Icon name="home" size={26} /> Back to admin
          </Link>
        </div>
      )}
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
