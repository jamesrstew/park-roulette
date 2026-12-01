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
import { COPY_LINK_HOW } from "@/lib/reels/insights";
import {
  linkReel,
  markAllTrue,
  markReelPosted,
  notThisReel,
  saveReelLine,
} from "@/lib/reels-actions";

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

/** Give up on getting the file ready after this long: the link still works. */
const READY_MS = 20_000;

/**
 * "Save video to Photos": once the button is on screen it fetches the
 * file, so the tap can open the share sheet right away (iOS only allows
 * that straight from a tap), where Save Video puts it in Photos. Nothing
 * downloads until the step is visible (a posted reel's folded steps fetch
 * nothing). Without file sharing, if the fetch is refused, or if it takes
 * longer than 20 s, it's a link to the file and a line on how to save it.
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
  const spot = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [got, setGot] = useState<
    { src: string; file: File } | { src: string; failed: true } | null
  >(null);

  useEffect(() => {
    const el = spot.current;
    if (!canShare || seen || !el) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [canShare, seen]);

  useEffect(() => {
    if (!canShare || !seen) return;
    let live = true;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), READY_MS);
    fetch(src, { signal: stop.signal })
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
      .catch(() => live && setGot({ src, failed: true }))
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      stop.abort();
    };
  }, [canShare, seen, src, filename, type]);

  const ready = got?.src === src && "file" in got ? got.file : null;
  const failed = !canShare || (got?.src === src && "failed" in got);
  const look = `crayon-btn wax relative w-full text-xl text-white ${thumb ? "min-h-16 pl-20" : ""} ${color === "blue" ? "bg-crayon-blue" : "bg-crayon-purple"}`;
  const art = thumb ? (
    // eslint-disable-next-line @next/next/no-img-element -- a signed private-store redirect
    <img
      src={thumb}
      alt=""
      className="absolute top-1/2 left-3 h-14 w-auto -translate-y-1/2 rounded-md border-2 border-ink bg-paper"
    />
  ) : (
    <Icon name="video" size={28} />
  );

  return (
    <div ref={spot} className="flex flex-col gap-1.5">
      {failed ? (
        <>
          <a href={src} target="_blank" rel="noreferrer" className={look}>
            {art}
            {label}
          </a>
          <p className="text-sm leading-snug text-ink-soft">{help}</p>
        </>
      ) : (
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
      )}
    </div>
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

/**
 * Step 2: every line, "They're all true!", and the all-true summary.
 * readOnly (a posted reel): the verdicts, no buttons.
 */
export function LineChecks({
  id,
  version,
  lines,
  readOnly = false,
}: {
  id: string;
  version: number;
  lines: Line[];
  readOnly?: boolean;
}) {
  const allTrue = lines.length > 0 && lines.every((l) => l.verdict?.ok);
  const [open, setOpen] = useState(false);
  /** The line whose note is open (one at a time). */
  const [editingN, setEditingN] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!lines.length)
    return (
      <p className="text-ink-soft">No lines in this one. Nothing to check!</p>
    );
  if (allTrue && !open && !readOnly)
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
      {!flagged && !readOnly ? (
        <p className="text-ink-soft">
          Tap True, or Fix it and say what we actually do.
        </p>
      ) : null}
      <ol className="flex flex-col gap-3">
        {lines.map((l) => (
          <LineCheck
            key={l.n}
            id={id}
            version={version}
            line={l}
            readOnly={readOnly}
            editing={editingN === l.n}
            onEdit={(on) => setEditingN(on ? l.n : null)}
          />
        ))}
      </ol>
      {/* Not while a line is flagged (it would wipe James's note) or a note is open. */}
      {!allTrue && !flagged && editingN === null && !readOnly ? (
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
  readOnly,
  editing,
  onEdit: setEditing,
}: {
  id: string;
  version: number;
  line: Line;
  readOnly: boolean;
  editing: boolean;
  onEdit: (on: boolean) => void;
}) {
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

      {readOnly ? (
        v?.ok ? (
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <Icon name="check" size={18} /> True
          </p>
        ) : null
      ) : editing ? (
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
 * A posted reel's steps, folded. They aren't rendered until opened, so a
 * posted page loads no video, cover or file.
 */
export function Fold({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer content-center text-center font-hand text-2xl underline">
        {label}
      </summary>
      {open ? (
        <div className="mt-6 flex flex-col gap-10">{children}</div>
      ) : null}
    </details>
  );
}

/**
 * While a line is flagged: the grab-and-post steps wait for the fixed
 * version, unless James wants to post this one anyway.
 */
export function HangTight({
  nextVersion,
  fixes,
  children,
}: {
  nextVersion: number;
  /** How many lines James flagged. */
  fixes: number;
  children: ReactNode;
}) {
  const [anyway, setAnyway] = useState(false);
  if (anyway) return <>{children}</>;
  return (
    <section className="doodle-box-alt flex flex-col items-center gap-3 p-5 text-center">
      <Icon name="pencil" size={56} className="animate-float" />
      <h2 className="font-hand text-4xl">Hang tight!</h2>
      <p className="max-w-xs leading-snug">
        Version {nextVersion} is coming with your{" "}
        {fixes === 1 ? "fix" : "fixes"}, usually within a day. We&apos;ll email
        you.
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

/** "Paste its link": match a reel to its Instagram post by hand. */
export function LinkReelForm({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = () =>
    start(async () => {
      setError(null);
      const r = await linkReel({ id, link });
      if (!r.ok) setError(r.error);
      else setLink("");
    });
  // One tap from Instagram's "Copy link"; if the phone won't let us read
  // the clipboard, the box is right there for a long-press paste.
  const field = useRef<HTMLInputElement>(null);
  const paste = async () => {
    setError(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) setLink(text);
      else setError(`Nothing copied yet. ${COPY_LINK_HOW}`);
    } catch {
      field.current?.focus();
      setError("Long-press the box and tap Paste.");
    }
  };
  return (
    <form
      className="flex w-full flex-col gap-2 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={`link-${id}`} className="sr-only">
        The reel&apos;s Instagram link
      </label>
      <div className="flex gap-2">
        <input
          id={`link-${id}`}
          ref={field}
          className="field min-h-11 min-w-0 flex-1"
          type="url"
          inputMode="url"
          placeholder="https://www.instagram.com/reel/..."
          value={link}
          onChange={(e) => setLink(e.target.value)}
          required
        />
        <button
          type="button"
          className="crayon-btn wax shrink-0 bg-crayon-yellow px-4 text-base text-ink"
          onClick={paste}
        >
          <Icon name="copy" size={20} /> Paste
        </button>
      </div>
      <button
        type="submit"
        className="crayon-btn wax w-full bg-crayon-blue text-lg text-white"
        disabled={pending || !link.trim()}
      >
        <Icon name="link" size={24} />
        {pending ? "Looking…" : "That's the one"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-crayon-red">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** "Not this one": undo a wrong match (asks once first). */
export function NotThisOne({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = () =>
    start(async () => {
      setError(null);
      const r = await notThisReel(id);
      if (!r.ok) setError(r.error);
      setSure(false);
    });
  return (
    <div className="flex flex-col items-center gap-1">
      {sure ? (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          <span>Forget this match and its numbers?</span>
          <button
            type="button"
            className="chip min-h-11"
            disabled={pending}
            onClick={go}
          >
            Yes, not this one
          </button>
          <button
            type="button"
            className="min-h-11 px-2 underline"
            onClick={() => setSure(false)}
          >
            Keep it
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="min-h-11 px-3 text-sm text-ink-soft underline"
          onClick={() => setSure(true)}
        >
          Not the right post?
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
