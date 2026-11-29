"use client";

import confetti from "canvas-confetti";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Icon, type IconName } from "@/components/icons";
import { CRAYONS } from "@/lib/crayons";
import { markAllTrue, markReelPosted, saveReelLine } from "@/lib/reels-actions";

/** The interactive bits of /admin/reels/<id>. */

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older iOS: a hidden textarea.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** A button that copies text and says so for a moment. */
export function CopyButton({
  text,
  label,
  copied = "Copied!",
  icon = "copy",
  ms = 1500,
  className,
}: {
  text: string;
  label: ReactNode;
  copied?: string;
  icon?: IconName;
  ms?: number;
  className: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        setState((await copyText(text)) ? "copied" : "failed");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setState("idle"), ms);
      }}
    >
      <Icon name={state === "copied" ? "check" : icon} size={22} />
      <span aria-live="polite">
        {state === "copied"
          ? copied
          : state === "failed"
            ? "Couldn't copy"
            : label}
      </span>
    </button>
  );
}

const noop = () => () => {};
/** Can this browser hand a file to the share sheet (iOS: Save Video)? */
function useCanShareFiles() {
  return useSyncExternalStore(
    noop,
    () =>
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function",
    () => false,
  );
}

/**
 * "Save video to Photos": fetches the file as soon as the page loads, so
 * the tap can open the share sheet right away (iOS only allows that
 * straight from a tap), where Save Video puts it in Photos. Without file
 * sharing, or if the fetch is refused, it's a link to the file and a line
 * on how to save it.
 */
export function SaveFile({
  src,
  filename,
  type,
  label,
  color,
  thumb,
  help,
}: {
  src: string;
  filename: string;
  type: string;
  label: string;
  color: "blue" | "purple";
  thumb?: string;
  help: string;
}) {
  const canShare = useCanShareFiles();
  const [got, setGot] = useState<
    { src: string; file: File } | { src: string; failed: true } | null
  >(null);
  useEffect(() => {
    if (!canShare) return;
    let live = true;
    fetch(src)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.blob();
      })
      .then((b) => {
        const file = new File([b], filename, { type });
        if (!live) return;
        setGot(
          navigator.canShare({ files: [file] })
            ? { src, file }
            : { src, failed: true },
        );
      })
      .catch(() => live && setGot({ src, failed: true }));
    return () => {
      live = false;
    };
  }, [canShare, src, filename, type]);

  const ready = got?.src === src && "file" in got ? got.file : null;
  const failed = !canShare || (got?.src === src && "failed" in got);
  const look = `crayon-btn wax w-full justify-start text-xl ${color === "blue" ? "bg-crayon-blue text-white" : "bg-crayon-purple text-white"}`;
  const art = thumb ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed private-store redirect
    <img
      src={thumb}
      alt=""
      className="h-14 w-auto shrink-0 rounded-md border-2 border-ink bg-paper"
    />
  ) : (
    <Icon name="video" size={28} />
  );

  if (failed)
    return (
      <div className="flex flex-col gap-1.5">
        <a href={src} target="_blank" rel="noreferrer" className={look}>
          {art}
          {label}
        </a>
        <p className="text-sm leading-snug text-ink-soft">{help}</p>
      </div>
    );
  return (
    <button
      type="button"
      className={look}
      disabled={!ready}
      onClick={() => {
        // Straight from the tap: iOS refuses a share sheet opened later.
        if (ready) navigator.share({ files: [ready] }).catch(() => {});
      }}
    >
      {art}
      {ready ? `${label} to Photos` : "Getting it ready…"}
    </button>
  );
}

export type Line = {
  n: number;
  label: string;
  name: string;
  say: string;
  sayKid?: string;
  color: string;
  isNew: boolean;
  verdict: { ok: boolean; note: string } | null;
};

/** Step 2: every line, "They're all true!", and the all-true summary. */
export function LineChecks({
  id,
  version,
  lines,
}: {
  id: string;
  version: number;
  lines: Line[];
}) {
  const allTrue = lines.length > 0 && lines.every((l) => l.verdict?.ok);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!lines.length)
    return (
      <p className="text-ink-soft">No lines in this one. Nothing to check!</p>
    );
  if (allTrue && !open)
    return (
      <div className="doodle-box flex items-center gap-3 p-3">
        <Icon name="check" size={30} />
        <p className="flex-1 font-hand text-2xl">All {lines.length} true.</p>
        <button
          type="button"
          className="crayon-btn bg-paper text-base"
          onClick={() => setOpen(true)}
        >
          Change
        </button>
      </div>
    );
  const flagged = lines.some((l) => l.verdict?.ok === false);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-ink-soft">
        {flagged
          ? "Got it. I'll rewrite what's flagged."
          : "Tap True, or Fix it and say what we actually do."}
      </p>
      <ol className="flex flex-col gap-3">
        {lines.map((l) => (
          <LineCheck key={l.n} id={id} version={version} line={l} />
        ))}
      </ol>
      {/* Not while a line is flagged: it would wipe James's note. */}
      {!allTrue && !flagged ? (
        <button
          type="button"
          className="crayon-btn wax w-full bg-crayon-green text-xl text-white"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await markAllTrue({ id, version });
              if (!r.ok) setError(r.error);
              else setOpen(false);
            })
          }
        >
          <Icon name="check" size={26} />
          They&apos;re all true!
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-crayon-red">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function LineCheck({
  id,
  version,
  line,
}: {
  id: string;
  version: number;
  line: Line;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(line.verdict?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const v = line.verdict;
  const flagged = v?.ok === false;

  useEffect(() => {
    if (!editing) return;
    box.current?.focus();
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [editing]);

  const save = (ok: boolean) =>
    start(async () => {
      setError(null);
      const r = await saveReelLine({
        id,
        version,
        n: line.n,
        ok,
        note: ok ? "" : note,
      });
      if (!r.ok) setError(r.error);
      else setEditing(false);
    });

  const said = (text: string, who?: string) => (
    <p
      className={`text-lg leading-snug ${flagged ? "line-through opacity-70" : ""}`}
    >
      {who ? (
        <span className="font-bold" style={{ color: line.color }}>
          {who}:{" "}
        </span>
      ) : null}
      {text.replace(/\n/g, " ")}
    </p>
  );

  return (
    <li
      className="doodle-box relative flex flex-col gap-2 p-3"
      style={{ borderColor: line.color }}
    >
      <div className="flex items-baseline gap-2">
        <span
          className="shrink-0 font-hand text-2xl"
          style={{ color: line.color }}
        >
          {line.label}
        </span>
        <span className="flex-1 font-hand text-2xl leading-tight">
          {line.name}
        </span>
        {line.isNew ? (
          <span className="chip shrink-0 bg-crayon-yellow text-base">
            <Icon name="sparkles" size={16} /> New line
          </span>
        ) : null}
      </div>
      {line.sayKid !== undefined ? said(line.sayKid, "Kid") : null}
      {said(line.say, line.sayKid !== undefined ? "Me" : undefined)}

      {flagged && !editing ? (
        <p className="flex items-start gap-1.5 text-base">
          <Icon name="pencil" size={20} />
          <span className="highlight">
            <b>Your note:</b> {v.note}
          </span>
        </p>
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-bold" htmlFor={`note-${line.n}`}>
            What&apos;s not right?
          </label>
          <textarea
            ref={box}
            id={`note-${line.n}`}
            className="field min-h-24 text-base"
            placeholder="Not true, we actually…"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="crayon-btn wax flex-1 bg-crayon-orange"
              disabled={pending || !note.trim()}
              onClick={() => save(false)}
            >
              <Icon name="pencil" size={22} />
              Save note
            </button>
            <button
              type="button"
              className="crayon-btn flex-none bg-paper"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Never mind
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={v?.ok === true}
            className={`crayon-btn flex-1 ${v?.ok ? "wax bg-crayon-green text-white" : "bg-paper"}`}
            disabled={pending}
            onClick={() => save(true)}
          >
            <Icon name="check" size={22} />
            True
          </button>
          <button
            type="button"
            aria-pressed={flagged}
            className={`crayon-btn flex-1 ${flagged ? "wax bg-crayon-orange" : "bg-paper"}`}
            disabled={pending}
            onClick={() => setEditing(true)}
          >
            <Icon name="pencil" size={22} />
            {flagged ? "Edit note" : "Fix it"}
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-crayon-red">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/**
 * While a line is flagged: the grab-and-post steps wait for the fixed
 * version, unless James wants to post this one anyway.
 */
export function HangTight({
  nextVersion,
  children,
}: {
  nextVersion: number;
  children: ReactNode;
}) {
  const [anyway, setAnyway] = useState(false);
  if (anyway) return <>{children}</>;
  return (
    <section className="doodle-box-alt flex flex-col items-center gap-3 p-5 text-center">
      <Icon name="pencil" size={56} className="animate-float" />
      <h2 className="font-hand text-4xl">Hang tight!</h2>
      <p className="max-w-xs leading-snug">
        Version {nextVersion} is coming with your fix. We&apos;ll email you when
        it&apos;s ready.
      </p>
      <button
        type="button"
        className="min-h-11 px-3 text-sm text-ink-soft underline"
        onClick={() => setAnyway(true)}
      >
        Post this version anyway
      </button>
    </section>
  );
}

function celebrate() {
  confetti({
    particleCount: 150,
    spread: 100,
    origin: { y: 0.7 },
    colors: Object.values(CRAYONS),
    scalar: 1.1,
    disableForReducedMotion: true,
  });
  navigator.vibrate?.([20, 40, 20]);
}

export function PostedButton({ id, posted }: { id: string; posted: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = () =>
    start(async () => {
      setError(null);
      const r = await markReelPosted(id, !posted);
      if (!r.ok) setError(r.error);
      else if (!posted) celebrate();
    });
  return (
    <div className="flex flex-col items-center gap-2">
      {posted ? (
        <button
          type="button"
          className="min-h-11 px-3 text-sm text-ink-soft underline"
          disabled={pending}
          onClick={toggle}
        >
          Oops, not posted yet
        </button>
      ) : (
        <button
          type="button"
          className="crayon-btn wax w-full bg-crayon-green text-xl text-white"
          disabled={pending}
          onClick={toggle}
        >
          <Icon name="stamp" size={26} />
          We posted it!
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-crayon-red">
          {error}
        </p>
      ) : null}
    </div>
  );
}
