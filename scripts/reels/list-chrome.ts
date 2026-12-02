/**
 * The list reel's template (list.html) in Chrome, for the drafter's
 * measuring and the renderer's frames: the same fonts and CSS, so what
 * the drafter fits is what the render draws.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import {
  dayOrder,
  type ListEvent,
  type ListMeasure,
  place,
} from "../../src/lib/reels/list";
import {
  footerOptions,
  isAllWeekend,
  metaOptions,
  nameCuts,
} from "../../src/lib/reels/list-format";

const HERE = dirname(fileURLToPath(import.meta.url));
const MAC_CHROME =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** Chrome (CHROME_PATH, else the Mac's), or a thrown error saying so. */
export function chromePath(): string {
  const chrome = process.env.CHROME_PATH || MAC_CHROME;
  if (!existsSync(chrome))
    throw new Error(
      `no Chrome at ${chrome}. Set CHROME_PATH to a Chrome or Chromium.`,
    );
  return chrome;
}

export async function openList(): Promise<{ browser: Browser; page: Page }> {
  const browser = await chromium.launch({ executablePath: chromePath() });
  const page = await browser.newPage({
    viewport: { width: 1080, height: 1920 },
  });
  await page.goto(`file://${join(HERE, "list.html")}`);
  return { browser, page };
}

type Measured = {
  nameLines: Record<string, number>;
  metaFits: Record<string, boolean>;
  footerHeights: Record<string, number>;
  heights: Record<string, number>;
  chip: number;
  gap: number;
};

const ask = (
  page: Page,
  texts: { names: string[]; metas: string[]; footers: string[] },
) =>
  page.evaluate(
    (t) =>
      (
        window as unknown as { measure: (t: unknown) => Promise<Measured> }
      ).measure(t),
    texts,
  );

/**
 * The events measured in the reel's fonts: every cut of each name, every
 * meta line it may take, and the footers its chosen names make.
 */
export async function chromeMeasure(
  events: readonly ListEvent[],
): Promise<ListMeasure> {
  const { browser, page } = await openList();
  try {
    const names = [...new Set(events.flatMap((e) => nameCuts(e.asListed)))];
    const metas = [
      ...new Set(events.flatMap((e) => metaOptions(e, e.days[0]))),
    ];
    // A two-line meta fits when each of its lines does.
    const lines = [...new Set(metas.flatMap((x) => x.split("\n")))];
    const got = await ask(page, { names, metas: lines, footers: [] });
    const make = (m: Measured): ListMeasure => ({
      nameLines: (n) => m.nameLines[n] ?? 99,
      metaFits: (x) => x.split("\n").every((line) => !!m.metaFits[line]),
      footerHeight: (f) => m.footerHeights[f] ?? Infinity,
      eventHeight: (nl, ml) => m.heights[`${nl}x${ml}`] ?? 9999,
      chip: m.chip,
      gap: m.gap,
    });
    const first = make(got);
    // The footer names the all-weekend events in their page order.
    const allWk = events
      .filter((e) => isAllWeekend(e.when))
      .sort(dayOrder)
      .map((e) => place(e, first).name);
    const f = await ask(page, {
      names: [],
      metas: [],
      footers: footerOptions(allWk),
    });
    return make({ ...got, footerHeights: f.footerHeights });
  } finally {
    await browser.close();
  }
}
