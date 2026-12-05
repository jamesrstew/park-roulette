/**
 * The crayon icons as SVG markup, made from the app's own <Icon> at render
 * time, so a reel's doodles are always the kit's current drawings.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Icon, isIconName } from "../../src/components/icons/index";
import type { ReelSpec } from "../../src/lib/reels/spec";

export { isIconName };

/**
 * Every icon a spec draws (plus the crown, the chip's pin and the end
 * card's crayon; a pairing reel's walk and drive chips and its hook's
 * doodles too).
 */
export function iconNames(spec: ReelSpec): string[] {
  const names = new Set(["crown", "pin", "crayon"]);
  if (spec.kind === "pairing")
    for (const n of [
      "footprints",
      "car",
      "playground",
      "home",
      "rain",
      "sparkles",
    ])
      names.add(n);
  for (const i of spec.items) {
    names.add(i.icon);
    if (i.icon2) names.add(i.icon2);
  }
  return [...names].filter(isIconName);
}

export function iconMarkup(names: string[]): Record<string, string> {
  return Object.fromEntries(
    names
      .filter(isIconName)
      .map((name) => [
        name,
        renderToStaticMarkup(createElement(Icon, { name, size: 96 })),
      ]),
  );
}
