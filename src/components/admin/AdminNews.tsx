"use client";

import { useState, useTransition } from "react";
import { ErrorLine } from "@/components/ErrorLine";
import { setNewsSwitch, setReelsMode } from "@/lib/client-actions";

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
    /** The weekly reel's mode, and REELS_MODE when Vercel sets it. */
    reelsMode: "off" | "stage" | "live";
    reelsModeEnv: "off" | "stage" | "live" | null;
    /** IG_ACCESS_TOKEN and IG_USER_ID are set (preflight can run). */
    canPreflight: boolean;
    posts: {
      id: number;
      kind: string;
      slotDate: string;
      status: string;
      reason: string | null;
    }[];
    signups: Record<string, number>;
  };
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-hand text-3xl">Bend Playground Passport</h2>
      <div className="doodle-box-alt flex flex-col gap-2 p-3">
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
              ? "On: posts are drawn and checked, and the preview is emailed. Nothing goes to Instagram."
              : "Off: posts publish to @park_roulette."
          }
        />
        <ReelsMode mode={social.reelsMode} env={social.reelsModeEnv} />
        <p className="text-sm text-ink-soft">
          Signups from Instagram this week: {social.signups.ig_bio ?? 0} bio
          link, {social.signups.ig_dm ?? 0} DM link, {social.signups.fb ?? 0}{" "}
          Facebook.
        </p>
        {social.posts.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {social.posts.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span>
                  {p.slotDate} {p.kind.replace("_", " ")}
                </span>
                <span className="flex items-center gap-2">
                  {social.canPreflight &&
                  p.kind !== "reel" &&
                  (p.status === "queued" || p.status === "dry_run") ? (
                    <Preflight id={p.id} />
                  ) : null}
                  <span className="chip text-xs" title={p.reason ?? undefined}>
                    {p.status.replace("_", " ")}
                  </span>
                </span>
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
}: {
  which:
    | "paused"
    | "dryRun"
    | "textsPaused"
    | "textsDryRun"
    | "socialPaused"
    | "socialDryRun";
  on: boolean;
  label: string;
  line: string;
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
          onChange={(e) =>
            start(async () => {
              setError(null);
              const r = await setNewsSwitch(which, e.target.checked);
              if (!r.ok) setError(r.error);
            })
          }
        />
        <span className="font-hand text-xl">{label}</span>
      </label>
      <p className="text-sm text-ink-soft">{line}</p>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </div>
  );
}

const REELS_MODES = [
  {
    mode: "off",
    label: "Off",
    line: "Off: the weekly reel isn't posted (it's still made on the Mac).",
  },
  {
    mode: "stage",
    label: "Stage",
    line: "Stage: Instagram gets the real reel with its song, and it stops there. Nothing posts.",
  },
  {
    mode: "live",
    label: "Live",
    line: "Live: the weekly reel posts Thursday at 7:45 pm.",
  },
] as const;

/** The weekly reel's mode: off, stage or live (one of three). */
function ReelsMode({
  mode,
  env,
}: {
  mode: "off" | "stage" | "live";
  env: "off" | "stage" | "live" | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const now = env ?? mode;
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="font-hand text-xl">Weekly reel</legend>
      <div className="flex gap-2">
        {REELS_MODES.map((m) => (
          <label
            key={m.mode}
            className="chip flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2"
          >
            <input
              type="radio"
              name="reels-mode"
              className="size-5"
              checked={mode === m.mode}
              disabled={pending}
              onChange={() =>
                start(async () => {
                  setError(null);
                  const r = await setReelsMode(m.mode);
                  if (!r.ok) setError(r.error);
                })
              }
            />
            {m.label}
          </label>
        ))}
      </div>
      <p className="text-sm text-ink-soft">
        {env
          ? `REELS_MODE=${env} in Vercel: ${REELS_MODES.find((m) => m.mode === env)!.line}`
          : REELS_MODES.find((m) => m.mode === now)!.line}
      </p>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </fieldset>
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
