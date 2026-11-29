/**
 * Every path a reels script is handed must stay inside this checkout (the
 * unattended run hands them over from Claude, so a path is never trusted):
 * specs under scripts/reels/specs, renders under .reels.
 */
import { realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const SPECS = resolve(ROOT, "scripts/reels/specs");
export const RENDERS = resolve(ROOT, ".reels");

/** The real path of p (or of its nearest existing parent, for a new file). */
function real(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    const up = dirname(p);
    return up === p ? p : resolve(real(up), p.slice(up.length + 1));
  }
}

/** Is p (resolved, links followed) inside dir? */
export function isInside(dir: string, p: string): boolean {
  const rel = relative(real(dir), real(resolve(p)));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/** p resolved, or a thrown error naming where it had to be. */
export function mustBeInside(dir: string, p: string, what: string): string {
  const abs = resolve(p);
  if (!isInside(dir, abs))
    throw new Error(
      `${what} must be inside ${relative(ROOT, dir) || "."} (got ${p})`,
    );
  return abs;
}
