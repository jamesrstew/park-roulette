/**
 * The weekly reel's modes and chips in James's words (a leaf: the admin's
 * client components import it). The stored mode "stage" is "Practice"
 * wherever a person reads it.
 */

export type Chip = { label: string; color: string };
export type ReelsModeName = "off" | "stage" | "live";

export const MODE_LABEL: Record<ReelsModeName, string> = {
  off: "Off",
  stage: "Practice",
  live: "Live",
};

export const MODE_LINE: Record<ReelsModeName, string> = {
  off: "Off: no reel goes up. We still make one each week.",
  stage:
    "Practice: Instagram checks the reel and its song Thursday, then we stop. Nobody sees it.",
  live: "Live: the reel posts itself Thursday at 7:45 pm.",
};

/** What James can do about this week's post now, from his phone. */
export type ReelAction =
  | { kind: "stop" }
  | { kind: "too-late" }
  | { kind: "retry" }
  | { kind: "check-instagram" }
  | { kind: "next-week" }
  | { kind: "none" };
