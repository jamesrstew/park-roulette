import { holidayHello, weekIndex } from "@/lib/weekend-pick";
import type { Greeting } from "./time";

/**
 * The issue's opener, every week (James, November 2026: "all texts need a
 * greeting. We shouldn't just jump into content ever." The email follows
 * the texts). A holiday week's greeting (time.ts greetingFor) comes first;
 * then the Friday text's own season and December lines (weekend-pick.ts
 * holidayHello), so Thursday's email and Friday's text greet a stretch of
 * the year alike; then a Thursday-morning rotation, one slot of it the
 * season's. Code suggests; the writer may say it in its own words. A
 * greeting with an exclamation point spends the issue's one.
 */
export type Hello = {
  opener: string;
  /** The holiday or season it greets, or null for the plain rotation. */
  occasion: string | null;
};

// Six, plus the season's slot; none says "Friday" or "afternoon" (the
// email goes out Thursday at 7 am). Most are calm, so the issue's one
// exclamation point is often free for something else.
const ROTATION = [
  "Good morning, Central Oregon.",
  "Happy Thursday, friends!",
  "Morning, parents.",
  "Hi, friends. Happy Thursday.",
  "Good morning!",
  "Hello, and happy almost-weekend.",
  "", // the season's line (SEASON)
];

const SEASON: Record<number, string> = {
  12: "Good morning from the high desert!",
  1: "Good morning from the high desert!",
  2: "Good morning from the high desert!",
  3: "Happy spring, Central Oregon!",
  4: "Happy spring, Central Oregon!",
  5: "Happy spring, Central Oregon!",
  6: "Happy summer, Central Oregon!",
  7: "Happy summer, Central Oregon!",
  8: "Happy summer, Central Oregon!",
  9: "Happy fall, Central Oregon!",
  10: "Happy fall, Central Oregon!",
  11: "Happy fall, Central Oregon!",
};

/** The text's Friday-only lines, said on a Thursday. */
const THURSDAY: Record<string, string | null> = {
  "First Friday of spring!": "Happy first weekend of spring!",
  "First Friday of fall!": "Happy first weekend of fall!",
  // Said the day after, never on Thanksgiving morning (time.ts greets
  // that week first anyway).
  "Hope you had a great Thanksgiving!": null,
  // Memorial Day's plain Friday hello: time.ts greets that week first.
  "Happy Friday, Central Oregon!": null,
};

export function weekHello(
  issueDate: string,
  greeting: Greeting | null | undefined,
): Hello {
  if (greeting) return { opener: greeting.opener, occasion: greeting.occasion };
  const text = holidayHello(issueDate);
  const line = text && (text in THURSDAY ? THURSDAY[text] : text);
  if (line) return { opener: line, occasion: "season" };
  const n = ROTATION.length;
  const slot = ((weekIndex(issueDate) % n) + n) % n;
  return {
    opener: ROTATION[slot] || SEASON[Number(issueDate.slice(5, 7))],
    occasion: null,
  };
}

/**
 * Does the opener start with a greeting? Any warm hello in the writer's
 * own words counts ("Good morning", "Happy ...", "Hope you ...", "Hi"),
 * and so does this week's suggested opener.
 */
export function opensWithGreeting(hello: string, suggested?: string): boolean {
  const h = hello
    .replace(/[’‘]/g, "'")
    .replace(/^["'“”\s]+/, "")
    .trim()
    .toLowerCase();
  if (suggested) {
    const s = suggested
      .toLowerCase()
      .replace(/[!.]+$/, "")
      .trim();
    if (s && h.startsWith(s)) return true;
  }
  return /^(?:well,?\s+|oh,?\s+|brr,?\s+)?(?:good (?:\w+ )?(?:morning|afternoon|day|evening)|morning|hello|hi|hiya|hey|howdy|happy|merry|ho ho ho|(?:i )?hope (?:you|your|everyone|y'all|all)|greetings|[\w']+ greetings|welcome|cheers to)\b/.test(
    h,
  );
}

/**
 * The opener's shape after the greeting: the first four words of the
 * first sentence that isn't a hello, with weekdays as "DAY"
 * ("DAY is your park"). Two issues in a row with the same shape read
 * like a template (fresh-eyes review, November 2026).
 */
export function openerShape(hello: string): string {
  const sentences = hello
    .replace(/’/g, "'")
    .split(/(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const body = sentences.find((t) => !opensWithGreeting(t)) ?? "";
  return body
    .toLowerCase()
    .replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day('s)?\b/g, "DAY")
    .replace(/[^a-zDAY' ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");
}
