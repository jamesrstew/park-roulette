import "server-only";
import { TEASER } from "@/components/social/news-fit";
import { type LayoutProblem, layoutProblems } from "./layout-check";
import type { PostSpec } from "./model";

/**
 * Bend family news drawn and layout-checked, with one refit: when the
 * teaser's hero leaves a hollow (the fit's estimate is cautious, so a
 * short headline can wrap to fewer lines than it planned for), the hero
 * steps up the ladder, a size at a time, until the drawn teaser passes;
 * it stops at the first size that runs off the card. Rendering is lazy,
 * as in store.ts.
 */
export async function drawNews(
  spec: PostSpec,
  {
    measure,
  }: {
    /** The teaser's problems at a size (tests stub it; default: drawn). */
    measure?: (slides: PostSpec["slides"]) => Promise<LayoutProblem[]>;
  } = {},
) {
  const R = await import("./render");
  const teaserAt =
    measure ??
    (async (slides: PostSpec["slides"]) =>
      layoutProblems(
        await R.slideLayout(await R.slidePng(slides, 0, null), slides[0]),
        "fill",
      ).map((p) => ({ slide: 1, ...p })));
  const drawn = await R.renderChecked(spec);
  const t = spec.slides[0];
  const hollow = drawn.problems.some(
    (p) => p.slide === 1 && (p.kind === "hollow" || p.kind === "thin"),
  );
  if (t?.t !== "newsteaser" || !hollow) return { spec, ...drawn };
  for (const size of [...TEASER.head].reverse()) {
    if (size <= (t.size ?? 0)) continue;
    const slides = [{ ...t, size }, ...spec.slides.slice(1)];
    const ps = await teaserAt(slides);
    // Bigger only runs further off the card: keep the size we had.
    if (ps.some((p) => p.kind === "overflow")) break;
    if (!ps.length) {
      const next = { ...spec, slides };
      return { spec: next, ...(await R.renderChecked(next)) };
    }
  }
  return { spec, ...drawn };
}
