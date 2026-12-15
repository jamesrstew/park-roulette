"use client";

import { useState, useTransition } from "react";
import { ErrorLine } from "@/components/ErrorLine";
import { setNewsSwitch, stopNewsPost } from "@/lib/client-actions";
import type { ReelsPanel } from "@/lib/reels/admin-data";
import {
  ReelChip,
  ReelsModeControl,
  ReelsThisWeek,
} from "@/components/admin/ReelsControl";

type IssueRow = {
  id: number;
  issueDate: string;
  status: string;
  subject: string | null;
  skipReason: string | null;
  dryRun: boolean;
  started: boolean;
  ok: boolean | null;
  sent: number;
  queued: number;
  failed: number;
  skipped: number;
};

/** Bend Playground Passport: the two switches and the recent issues. */
export function AdminNews({
  paused,
  dryRun,
  textsPaused,
  textsDryRun,
  textsPausedReason,
  heartbeat,
  audience,
  issues,
  social,
  reels,
}: {
  paused: boolean;
  dryRun: boolean;
  textsPaused: boolean;
  textsDryRun: boolean;
  textsPausedReason: string | null;
  /** When the Thursday sender last ran, as text. */
  heartbeat: string;
  /** Confirmed subscribers right now. */
  audience: number;
  issues: IssueRow[];
  /** Instagram (lib/social): switches, recent posts, this week's signups. */
  social: {
    enabled: boolean;
    dryRun: boolean;
    envOff: boolean;
    /** Bend family news (Monday's news carousel) is on. */
    bendNews: boolean;
    /** Season draws on recommendations (lib/season.ts). */
    seasonDraws: boolean;
    /** IG_ACCESS_TOKEN and IG_USER_ID are set (preflight can run). */
    canPreflight: boolean;
    posts: {
      id: number;
      kind: string;
      slotDate: string;
      status: string;
      reason: string | null;
      /** A reel row's chip (lib/reels/post-status.ts). */
      chip: { label: string; color: string } | null;
      /** A news post's candidates (the story, then backups), for the veto. */
      newsItems?:
        { key: string | null; headline: string; refused: boolean }[] | null;
    }[];
    signups: Record<string, number>;
  };
  /** The weekly reel: its mode and this week's post. */
  reels: ReelsPanel;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-hand text-3xl">Bend Playground Passport</h2>
      <div className="doodle-box-alt flex flex-col gap-2 p-3">
        <h3 className="font-hand text-2xl">All channels</h3>
        <Switch
          which="seasonDraws"
          on={social.seasonDraws}
          label="Only sell what's in season"
          confirmOn="Turn this on? From the next post made, Instagram, the email and the Friday text only recommend what's good that month. Queued posts stay as they are."
          line={
            social.seasonDraws
              ? "On: Instagram, the email and the Friday text only recommend what's good that month, from the next post made. Queued posts never change."
              : "Off: recommendations work as they always have. On, Instagram, the email and the Friday text only recommend what's good that month, from the next post made (queued posts never change). A Monday email previews it for three weeks after the switch moves."
          }
        />
        <h3 className="mt-2 font-hand text-2xl">The Thursday email</h3>
        <Switch
          which="paused"
          on={paused}
          label="Kill switch"
          line={
            paused
              ? "On: nothing sends, and a send in progress stops."
              : "Off: Thursday's issue sends as usual."
          }
        />
        <Switch
          which="dryRun"
          on={dryRun}
          label="Dry run"
          line={
            dryRun
              ? "On: each issue goes only to ALERT_EMAIL, labeled."
              : "Off: each issue goes to every confirmed subscriber."
          }
        />
        <h3 className="mt-2 font-hand text-2xl">Weekend Pick (Friday texts)</h3>
        <Switch
          which="textsPaused"
          on={textsPaused}
          label="Texts kill switch"
          line={
            textsPaused
              ? `On: no Weekend Pick goes out.${textsPausedReason ? ` ${textsPausedReason}` : ""}`
              : "Off: Friday's Weekend Pick sends as usual."
          }
        />
        <Switch
          which="textsDryRun"
          on={textsDryRun}
          label="Texts dry run"
          line={
            textsDryRun
              ? "On: the Weekend Pick goes only to admins' numbers (or the log)."
              : "Off: it goes to every confirmed number."
          }
        />
        <h3 className="mt-2 font-hand text-2xl">Instagram</h3>
        <Switch
          which="socialPaused"
          on={!social.enabled}
          label="Instagram kill switch"
          line={
            social.envOff
              ? "SOCIAL_PUBLISH=off in Vercel: nothing posts, whatever this says."
              : !social.enabled
                ? "On: nothing is made, posted or DM'd."
                : "Off: posts go out on schedule."
          }
        />
        <Switch
          which="socialDryRun"
          on={social.dryRun}
          label="Instagram dry run"
          line={
            social.dryRun
              ? "On: posts are drawn and checked, and the preview is emailed. Nothing posts, and the weekly reel goes no further than Practice."
              : "Off: posts publish to @park_roulette. The weekly reel follows How reels post below."
          }
        />
        <span id="bend-news" />
        <Switch
          which="bendNews"
          on={social.bendNews}
          label="Bend family news"
          line={
            social.bendNews
              ? "On: Monday's news carousel is checked against each source and goes out at 7:30 am (dry run and the kill switch still apply)."
              : "Off: no Monday news carousel. The routine's drafts are refused and a queued one is skipped."
          }
        />
        <div className="doodle-box flex flex-col gap-3 p-3">
          <ReelsModeControl {...reels.state} />
          <ReelsThisWeek list={reels.thisWeek} pairing={reels.pairing} />
        </div>
        <p className="text-sm text-ink-soft">
          Signups from Instagram this week: {social.signups.ig_bio ?? 0} bio
          link, {social.signups.ig_dm ?? 0} DM link, {social.signups.fb ?? 0}{" "}
          Facebook.
        </p>
        {social.posts.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {social.posts.map((p) => (
              <li
                key={p.id}
                id={p.kind === "bend_news" ? `bend-news-${p.id}` : undefined}
                className="flex flex-wrap justify-between gap-2"
              >
                <span>
                  {p.slotDate} {p.kind.replace("_", " ")}
                </span>
                <span className="flex items-center gap-2">
                  {p.kind === "bend_news" && p.status === "queued" ? (
                    <StopNews id={p.id} />
                  ) : null}
                  {social.canPreflight &&
                  p.kind !== "reel" &&
                  (p.status === "queued" || p.status === "dry_run") ? (
                    <Preflight id={p.id} />
                  ) : null}
                  {p.chip ? (
                    <ReelChip chip={p.chip} />
                  ) : (
                    <span
                      className="chip text-xs"
                      title={p.reason ?? undefined}
                    >
                      {p.status.replace("_", " ")}
                    </span>
                  )}
                </span>
                {p.kind === "bend_news" &&
                p.status === "queued" &&
                p.newsItems?.length ? (
                  <ol className="flex w-full flex-col gap-1 pl-2">
                    {p.newsItems.map((it, i) =>
                      it.key ? (
                        <li
                          key={it.key}
                          id={`bend-news-${p.id}-${it.key}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className={it.refused ? "line-through" : ""}>
                            {i ? `Backup ${i}` : "Story"}: {it.headline}
                          </span>
                          {it.refused ? (
                            <span className="chip text-xs">
                              Won&apos;t post
                            </span>
                          ) : (
                            <StopNews id={p.id} itemKey={it.key} />
                          )}
                        </li>
                      ) : null,
                    )}
                  </ol>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-sm text-ink-soft">
          {audience} confirmed {audience === 1 ? "subscriber" : "subscribers"}.
          Sender last ran {heartbeat}.
        </p>
      </div>
      {issues.length === 0 ? (
        <p className="text-sm text-ink-soft">No issues yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {issues.map((i) => (
            <li key={i.id} className="doodle-box p-3 text-sm">
              <p className="flex items-baseline justify-between gap-2">
                <b>{i.issueDate}</b>
                <span className="chip text-xs">
                  {i.status === "draft" && i.started
                    ? "sending"
                    : i.status === "draft" && i.dryRun
                      ? "draft (dry run sent)"
                      : i.status}
                </span>
              </p>
              {i.subject ? <p className="truncate">{i.subject}</p> : null}
              {i.skipReason ? (
                <p className="text-ink-soft">{i.skipReason.split("\n")[0]}</p>
              ) : null}
              {i.status === "draft" && i.ok === false ? (
                <p className="text-ink-soft">Last check failed.</p>
              ) : null}
              {i.started || i.status === "sent" ? (
                <p className="text-ink-soft">
                  {i.sent} sent · {i.queued} queued · {i.failed} failed ·{" "}
                  {i.skipped} stopped first
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Switch({
  which,
  on,
  label,
  line,
  confirmOn,
}: {
  which:
    | "paused"
    | "dryRun"
    | "textsPaused"
    | "textsDryRun"
    | "socialPaused"
    | "socialDryRun"
    | "bendNews"
    | "seasonDraws";
  on: boolean;
  label: string;
  line: string;
  /** Asked before turning it on (cancel leaves it off). */
  confirmOn?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-6"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            if (next && confirmOn && !window.confirm(confirmOn)) return;
            start(async () => {
              setError(null);
              const r = await setNewsSwitch(which, next);
              if (!r.ok) setError(r.error);
            });
          }}
        />
        <span className="font-hand text-xl">{label}</span>
      </label>
      <p className="text-sm text-ink-soft">{line}</p>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </div>
  );
}

/**
 * Make real Instagram containers for this post and read their status,
 * never publishing (they expire in 24 hours): proves Meta can fetch our
 * media before dry run goes off.
 */
function Preflight({ id }: { id: number }) {
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        className="chip min-h-11 text-xs"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            // A route, not a server action: server actions are bundled with
            // every page, and this one draws on the renderer and Meta.
            const r = await fetch("/api/admin/social-preflight", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ id }),
            })
              .then(
                (res) =>
                  res.json() as Promise<{ lines?: string[]; error?: string }>,
              )
              .catch(() => ({
                error: "No answer. Try again?",
                lines: undefined,
              }));
            if (r.error) return setError(r.error);
            setLines(r.lines ?? []);
          })
        }
      >
        {pending ? "Checking…" : "Preflight"}
      </button>
      {lines ? (
        <span role="status" className="text-xs text-ink-soft">
          {lines.join(" ")}
        </span>
      ) : null}
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </span>
  );
}

/**
 * Bend family news's veto (the Sunday preview email links each one here):
 * one candidate story (itemKey), or the whole queued post. Until the post
 * leaves the queue at the 7 am run; after that it says it's too late.
 */
function StopNews({ id, itemKey }: { id: number; itemKey?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        className="chip min-h-11 text-xs"
        disabled={pending || done}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await stopNewsPost(id, itemKey);
            if (r.ok) {
              setDone(true);
              if ("note" in r && r.note) setError(r.note);
            } else setError(r.error);
          })
        }
      >
        {done
          ? "Won't post"
          : itemKey
            ? "Don't post this one"
            : "Don't post any"}
      </button>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </span>
  );
}
