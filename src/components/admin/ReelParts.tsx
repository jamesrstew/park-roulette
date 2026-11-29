"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { CRAYONS } from "@/lib/crayons";
import { markReelPosted, saveReelLine } from "@/lib/reels-actions";

/** The interactive bits of /admin/reels/<id>: copy, line checks, posted. */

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

export function CopyCaption({ caption }: { caption: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="crayon-btn wax w-full bg-crayon-yellow text-xl"
      onClick={async () => {
        setState((await copyText(caption)) ? "copied" : "failed");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setState("idle"), 2500);
      }}
    >
      <Icon name={state === "copied" ? "check" : "copy"} size={26} />
      {state === "copied"
        ? "Copied! Paste it in Instagram"
        : state === "failed"
          ? "Couldn't copy. Press and hold the text"
          : "Copy caption"}
    </button>
  );
}

type Line = {
  n: number;
  label: string;
  name: string;
  say: string;
  sayKid?: string;
  color: string;
  verdict: { ok: boolean; note: string } | null;
};

export function LineCheck({ id, line }: { id: string; line: Line }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(line.verdict?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const v = line.verdict;

  const save = (ok: boolean) =>
    start(async () => {
      setError(null);
      const r = await saveReelLine({ id, n: line.n, ok, note: ok ? "" : note });
      if (!r.ok) setError(r.error);
      else setEditing(false);
    });

  return (
    <li
      className="doodle-box relative flex flex-col gap-2 p-3"
      style={{ borderColor: line.color }}
    >
      <div className="flex items-baseline gap-2">
        <span
          className="shrink-0 font-body text-xl font-extrabold"
          style={{ color: line.color }}
        >
          {line.label}
        </span>
        <span className="font-hand text-2xl leading-tight">{line.name}</span>
      </div>
      {line.sayKid !== undefined ? (
        <p className="text-lg leading-snug">
          <span className="font-bold" style={{ color: line.color }}>
            Kid:{" "}
          </span>
          {line.sayKid.replace(/\n/g, " ")}
        </p>
      ) : null}
      <p className="text-lg leading-snug">
        {line.sayKid !== undefined ? (
          <span className="font-bold" style={{ color: line.color }}>
            Me:{" "}
          </span>
        ) : null}
        {line.say.replace(/\n/g, " ")}
      </p>

      {v && !editing ? (
        <p
          className="flex items-start gap-1.5 text-sm"
          style={{ color: v.ok ? CRAYONS.green : CRAYONS.red }}
        >
          <Icon name={v.ok ? "check" : "pencil"} size={18} />
          <span>{v.ok ? "True for us." : `Fix: ${v.note}`}</span>
        </p>
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-bold" htmlFor={`note-${line.n}`}>
            What&apos;s not right?
          </label>
          <textarea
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
            aria-pressed={v?.ok === false}
            className={`crayon-btn flex-1 ${v?.ok === false ? "wax bg-crayon-orange" : "bg-paper"}`}
            disabled={pending}
            onClick={() => setEditing(true)}
          >
            <Icon name="pencil" size={22} />
            {v?.ok === false ? "Edit note" : "Fix it"}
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

export function PostedButton({ id, posted }: { id: string; posted: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const toggle = () =>
    start(async () => {
      setError(null);
      const r = await markReelPosted(id, !posted);
      if (!r.ok) setError(r.error);
    });
  return (
    <div className="flex flex-col items-center gap-2">
      {posted ? (
        <>
          <p className="flex items-center gap-2 font-hand text-3xl text-crayon-green">
            <Icon name="party" size={36} />
            Posted. Nice one!
          </p>
          <button
            type="button"
            className="min-h-11 px-3 text-sm underline"
            disabled={pending}
            onClick={toggle}
          >
            Oops, not yet
          </button>
        </>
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
