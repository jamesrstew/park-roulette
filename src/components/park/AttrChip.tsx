import type { ButtonHTMLAttributes } from "react";
import { Icon, attrIcon } from "@/components/icons";
import { ATTRIBUTES } from "@/lib/features";

const HEADS_UP_BG =
  "bg-[color-mix(in_srgb,var(--color-crayon-orange)_22%,#fffdf7)]";

/** An out-of-season feature's icon: still there, colored in softly. */
export const OFF_SEASON_ICON = "opacity-60 grayscale";

/** The months after an out-of-season feature's label: "· June to September". */
export function SeasonMonths({ months }: { months: string }) {
  return (
    <span className="text-[0.85em] text-ink-soft">
      <span aria-hidden>· </span>
      <span className="sr-only">, open </span>
      {months}
    </span>
  );
}

/** A read-only report-card sticker: icon, label, and how many critics said so. */
export function AttrSticker({
  k,
  count,
  fromMap,
  tilt = 0,
  off = null,
}: {
  k: string;
  /** Explorer reports. */
  count: number;
  /** Shown only because the map says so (not checked yet). */
  fromMap: boolean;
  tilt?: number;
  /** Out of season: its months ("June to September"), shown muted. */
  off?: string | null;
}) {
  const a = ATTRIBUTES[k];
  if (!a) return null;
  const heads = a.kind === "heads_up";
  return (
    <li
      className={`chip text-[1.05rem] ${heads ? `${HEADS_UP_BG} border-crayon-red` : ""} ${fromMap ? "border-dashed border-ink/50 text-ink-soft" : ""} ${off ? "border-ink/40 bg-transparent text-ink-soft" : ""}`}
      style={{ rotate: `${tilt}deg` }}
      title={
        fromMap
          ? "From the map. Might be wrong!"
          : `${count} critic${count === 1 ? "" : "s"} said so`
      }
    >
      <Icon
        name={attrIcon(k)}
        size={22}
        className={off ? OFF_SEASON_ICON : undefined}
      />
      {a.label}
      {off && <SeasonMonths months={off} />}
      {count > 1 && (
        <span
          className={`-mr-1 ml-0.5 rounded-full px-1.5 text-sm leading-5 font-bold text-white ${heads ? "bg-crayon-red" : "bg-ink"}`}
          aria-label={`${count} reports`}
        >
          ×{count}
        </span>
      )}
    </li>
  );
}

/** A tappable attribute chip for pickers. */
export function AttrToggle({
  k,
  on,
  hint,
  ...p
}: { k: string; on: boolean; hint?: boolean } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
>) {
  const a = ATTRIBUTES[k];
  if (!a) return null;
  const heads = a.kind === "heads_up";
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`chip relative min-h-11 text-[1.05rem] ${heads ? "border-crayon-red" : ""} ${heads && on ? "!bg-crayon-orange" : ""}`}
      {...p}
    >
      <Icon name={attrIcon(k)} size={22} />
      {a.label}
      {hint && !on && (
        <span
          className="absolute -top-2 -right-1.5 grid place-items-center rounded-full border-2 border-ink bg-white p-px"
          title="The map says it's here"
        >
          <Icon name="map" size={13} />
          <span className="sr-only">(on the map)</span>
        </span>
      )}
    </button>
  );
}
