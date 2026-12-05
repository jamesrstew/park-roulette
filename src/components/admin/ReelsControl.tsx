"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ErrorLine } from "@/components/ErrorLine";
import { Icon } from "@/components/icons";
import { setReelsMode } from "@/lib/client-actions";
import {
  type Chip,
  MODE_LABEL,
  MODE_LINE,
  type ReelAction,
  type ReelsModeName,
} from "@/lib/reels/mode-words";
import { retryReelPostAction, stopReelPostAction } from "@/lib/reels-actions";

/**
 * The weekly reel's controls (/admin and /admin/reels): its mode (Off,
 * Practice, Live), this week's post as a chip, and the one stop James
 * needs from his phone. The stored mode "stage" reads "Practice".
 */

const MODES: ReelsModeName[] = ["off", "stage", "live"];
const FILL: Record<ReelsModeName, string> = {
  off: "bg-crayon-orange",
  stage: "bg-crayon-blue",
  live: "bg-crayon-green",
};

export function ReelChip({ chip }: { chip: Chip }) {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full border-2 px-2.5 py-0.5 font-hand text-base"
      style={{ borderColor: chip.color, color: chip.color }}
    >
      {chip.label}
    </span>
  );
}

export function ReelsModeControl({
  stored,
  env,
  dryRun,
  effective,
}: {
  stored: ReelsModeName;
  env: ReelsModeName | null;
  dryRun: boolean;
  effective: ReelsModeName;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const locked = env !== null;
  return (
    <fieldset className="flex flex-col gap-2" disabled={pending || locked}>
      <legend className="mb-1 font-hand text-2xl">How reels post</legend>
      <div className="flex gap-2">
        {MODES.map((m) => {
          const on = stored === m;
          return (
            <label
              key={m}
              className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-ink px-3 font-hand text-xl ${
                on ? `${FILL[m]} text-white` : "bg-paper text-ink"
              } ${locked ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="radio"
                name="reels-mode"
                className="sr-only"
                checked={on}
                onChange={() =>
                  start(async () => {
                    setError(null);
                    const r = await setReelsMode(m);
                    if (!r.ok) setError(r.error);
                  })
                }
              />
              {MODE_LABEL[m]}
            </label>
          );
        })}
      </div>
      <p className="text-sm text-ink-soft">{MODE_LINE[effective]}</p>
      {locked ? (
        <p className="text-sm font-bold text-ink">
          Set to {MODE_LABEL[env]} in Vercel (REELS_MODE), so these buttons are
          locked. Here it says {MODE_LABEL[stored]}.
        </p>
      ) : null}
      {dryRun && (env ?? stored) === "live" ? (
        <p className="text-sm font-bold text-ink">
          Instagram dry run is on, so this runs as Practice.
        </p>
      ) : null}
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </fieldset>
  );
}

/** "This week:" the post's chip, its reel and what James can do. */
export function ReelThisWeek({
  chip,
  reelId,
  postId,
  action,
  showLink = true,
  label = "This week:",
  kind = "list",
}: {
  chip: Chip;
  reelId: string | null;
  postId: number | null;
  action: ReelAction;
  showLink?: boolean;
  label?: string;
  kind?: "list" | "pairing";
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-hand text-xl">{label}</span>
        <ReelChip chip={chip} />
        {showLink && reelId ? (
          <Link
            href={`/admin/reels/${reelId}`}
            className="flex min-h-11 items-center gap-1 text-sm underline"
          >
            See the reel <Icon name="arrow_right" size={16} />
          </Link>
        ) : null}
      </p>
      {postId != null ? (
        <ReelPostActions postId={postId} action={action} kind={kind} />
      ) : null}
    </div>
  );
}

type WeekReel = {
  chip: Chip;
  reelId: string | null;
  post: { id: number } | null;
  action: ReelAction;
};

/**
 * This week's automatic reels: the list reel, and on a park pairings
 * week the pairing reel too (Wednesday's, in the carousel's place), each
 * with its label, chip and controls.
 */
export function ReelsThisWeek({
  list,
  pairing,
}: {
  list: WeekReel;
  pairing: WeekReel | null;
}) {
  const row = (r: WeekReel, label: string, kind?: "pairing") => (
    <ReelThisWeek
      kind={kind}
      label={label}
      chip={r.chip}
      reelId={r.reelId}
      postId={r.post?.id ?? null}
      action={r.action}
    />
  );
  if (!pairing) return row(list, "This week:");
  return (
    <>
      {row(pairing, "Wednesday's pairings:", "pairing")}
      {row(list, "Thursday's list:")}
    </>
  );
}

/** Stop it, try it again, or say plainly why there's nothing to do. */
export function ReelPostActions({
  postId,
  action,
  kind = "list",
}: {
  postId: number;
  action: ReelAction;
  /** The pairing reel's stop keeps its carousel home too. */
  kind?: "list" | "pairing";
}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (done)
    return (
      <p role="status" className="font-hand text-xl">
        {done}
      </p>
    );
  const button = (
    label: string,
    color: string,
    run: () => Promise<{ ok: boolean; error?: string }>,
    ok: string,
  ) => (
    <>
      <button
        type="button"
        disabled={pending}
        className={`crayon-btn wax w-full ${color} text-xl text-white`}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await run().catch(() => ({
              ok: false,
              error: "No answer. Try again?",
            }));
            if (!r.ok) setError(r.error ?? "That didn't work.");
            else setDone(ok);
          })
        }
      >
        {pending ? "One sec…" : label}
      </button>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </>
  );
  switch (action.kind) {
    case "stop":
      return button(
        "Don't post this one",
        "bg-crayon-red",
        () => stopReelPostAction(postId),
        kind === "pairing"
          ? "OK, this week's pairings stay home (the reel and the carousel)."
          : "OK, this week's reel stays home.",
      );
    case "retry":
      return button(
        "Try again",
        "bg-crayon-blue",
        () => retryReelPostAction(postId),
        "OK! It goes at the next run (within 15 minutes).",
      );
    case "too-late":
      return (
        <p className="text-sm text-ink-soft">
          Going up now. Too late to stop it.
        </p>
      );
    case "check-instagram":
      return (
        <p className="text-sm font-bold text-ink">
          Check @park_roulette first. It may already be up.
        </p>
      );
    case "next-week":
      return (
        <p className="text-sm text-ink-soft">
          It&apos;ll try again next week. Nothing to do.
        </p>
      );
    default:
      return null;
  }
}
