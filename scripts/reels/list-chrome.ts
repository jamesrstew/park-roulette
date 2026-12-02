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
  type ListEvent,
  type ListMeasure,
  place,
} from "../../src/lib/reels/list";
import {
  metaOptions,
  nameCuts,
  teaserOptions,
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
  teaserFits: Record<string, boolean>;
  heights: Record<string, number>;
  chip: number;
  gap: number;
};

const ask = (
  page: Page,
  texts: { names: string[]; metas: string[]; teasers: string[] },
) =>
  page.evaluate(
    (t) =>
      (
        window as unknown as { measure: (t: unknown) => Promise<Measured> }
      ).measure(t),
    texts,
  );

/** A failure, saying which step of the measuring it was. */
async function step<T>(what: string, f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    throw new Error(`${what}: ${(e as Error).message}`);
  }
}

/**
 * The events measured in the reel's fonts: every cut of each name, every
 * meta line it may take, and the hook teasers its best events make (for
 * any count the drafter may end on). An event none of whose names fits
 * is left to the drafter, which leaves it out and says why.
 */
export async function chromeMeasure(
  events: readonly ListEvent[],
): Promise<ListMeasure> {
  const { browser, page } = await step(
    "opening scripts/reels/list.html in Chrome",
    openList,
  );
  try {
    const names = [...new Set(events.flatMap((e) => nameCuts(e.asListed)))];
    const metas = [
      ...new Set(events.flatMap((e) => metaOptions(e, e.days[0]))),
    ];
    // A two-line meta fits when each of its lines does.
    const lines = [...new Set(metas.flatMap((x) => x.split("\n")))];
    const got = await step(
      `measuring ${names.length} names and ${lines.length} time-and-place lines (the fonts load from Google Fonts)`,
      () => ask(page, { names, metas: lines, teasers: [] }),
    );
    const make = (m: Measured): ListMeasure => ({
      nameLines: (n) => m.nameLines[n] ?? 99,
      metaFits: (x) => x.split("\n").every((line) => !!m.metaFits[line]),
      teaserFits: (t) => !!m.teaserFits[t],
      eventHeight: (nl, ml) => m.heights[`${nl}x${ml}`] ?? 9999,
      chip: m.chip,
      gap: m.gap,
    });
    const first = make(got);
    const top = [...events]
      .sort((a, b) => a.rank - b.rank)
      .flatMap((e) => {
        try {
          return [{ name: place(e, first).name, eventKind: e.kind }];
        } catch {
          return [];
        }
      })
      .map((e, i) => ({ ...e, n: i + 1, rank: i + 1 }));
    const teasers = [
      ...new Set(
        top.flatMap((_, k) =>
          k >= 1 ? teaserOptions(top.slice(0, k + 1)) : [],
        ),
      ),
    ];
    const t = await step(`measuring ${teasers.length} hook teasers`, () =>
      ask(page, { names: [], metas: [], teasers }),
    );
    return make({ ...got, teaserFits: t.teaserFits });
  } finally {
    await browser.close();
  }
}
