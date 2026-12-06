import {
  circle,
  ellipse,
  fill,
  ink,
  line,
  type Part,
  poly,
  rect,
  shape,
  solid,
  sparkle,
  star,
  wedge,
} from "./kit";

/**
 * Every icon in the crayon set, drawn on a 24-unit grid. Keep shapes inside
 * roughly 2..22, outlines on the shared INK_W weight, and only crayon-box
 * colors. Names match features.ts attribute keys where one exists, so
 * <Icon name={attrKey} /> just works.
 */

// ---------- reusable bits ----------

const HEART =
  "M12 21 C6 16.6 2.4 13.4 2.4 8.8 C2.4 5.6 4.8 3.4 7.6 3.4 C9.6 3.4 11 4.6 12 6.2 C13 4.6 14.4 3.4 16.4 3.4 C19.2 3.4 21.6 5.6 21.6 8.8 C21.6 13.4 18 16.6 12 21 Z";

const slideParts = (chute: "yellow" | "pink"): Part[] => [
  // ladder
  ink("M4 21.5 L6 6 M8.6 21.5 L10 7.5", { w: 2 }),
  line("M5.2 17.5 L8.9 17.5 M5.7 13.5 L9.3 13.5 M6.2 9.8 L9.7 9.8", { w: 1.6 }),
  // chute
  ...shape(
    chute,
    "M5 5.4 L9 5.4 C14.5 5.4 15.5 17 21.6 17.6 L21.6 20.8 C13.5 20.6 12.6 9.2 8.4 8.8 L5 8.8 Z",
  ),
];

const figures = (): Part[] => [
  // him
  ...shape("blue", circle(7, 4.6, 2.1)),
  ...shape(
    "blue",
    "M4.2 8.6 L9.8 8.6 L9.8 14.8 L8.6 14.8 L8.6 20.6 L5.4 20.6 L5.4 14.8 L4.2 14.8 Z",
  ),
  // her
  ...shape("pink", circle(17, 4.6, 2.1)),
  ...shape(
    "pink",
    "M15.4 8.6 L18.6 8.6 L21.2 15.6 L18.6 15.6 L18.6 20.6 L15.4 20.6 L15.4 15.6 L12.8 15.6 Z",
  ),
];

const car = (body: "blue" | "red"): Part[] => [
  ...shape(
    body,
    "M2.4 16.4 L2.4 12.6 C2.4 11.6 3.2 11 4.2 10.9 L6.6 10.6 L9.2 6.4 L15.8 6.4 L18.6 10.6 L20.2 10.9 C21.1 11.1 21.6 11.8 21.6 12.8 L21.6 16.4 Z",
  ),
  solid(
    "paper",
    "M8.6 10.6 L10.4 7.9 L11.8 7.9 L11.8 10.6 Z M13.4 10.6 L13.4 7.9 L15 7.9 L16.8 10.6 Z",
  ),
  ...shape("ink", circle(7.2, 16.6, 2.5)),
  ...shape("ink", circle(16.8, 16.6, 2.5)),
  solid("paper", circle(7.2, 16.6, 0.9)),
  solid("paper", circle(16.8, 16.6, 0.9)),
];

const speaker = (): Part[] => [
  ...shape(
    "orange",
    "M2.8 9.4 L6.6 9.4 L11.6 5 L11.6 19 L6.6 14.6 L2.8 14.6 Z",
  ),
];

// ---------- the set ----------

export const DRAWINGS = {
  // ===== nav tabs =====
  spin: [
    ...(
      ["red", "yellow", "blue", "green", "orange", "purple"] as const
    ).flatMap((c, i) => [
      fill(c, wedge(12, 13.2, 8.6, i * 60, (i + 1) * 60), { gap: 1.5 }),
    ]),
    ink(circle(12, 13.2, 8.6)),
    line(
      "M12 13.2 L12 4.6 M12 13.2 L19.45 8.9 M12 13.2 L19.45 17.5 M12 13.2 L12 21.8 M12 13.2 L4.55 17.5 M12 13.2 L4.55 8.9",
      { w: 1.1 },
    ),
    ...shape("paper", circle(12, 13.2, 1.7), { w: 1.8 }),
    ...shape("red", "M9.6 1.6 L14.4 1.6 L12 6 Z", { w: 1.9 }),
  ],
  map: [
    fill("green", poly([3, 6], [9, 3.8], [9, 18], [3, 20.2])),
    fill("yellow", poly([9, 3.8], [15, 6], [15, 20.2], [9, 18])),
    fill("green", poly([15, 6], [21, 3.8], [21, 18], [15, 20.2])),
    line("M5 16.5 C7.5 14 9.5 15.5 11.5 12.5 S14.5 9 16 10", {
      w: 1.6,
      color: "red",
      dash: "1.6 1.8",
    }),
    line("M16.5 8 L19.5 11 M19.5 8 L16.5 11", { w: 2, color: "red" }),
    ink(
      "M3 6 L9 3.8 L15 6 L21 3.8 L21 18 L15 20.2 L9 18 L3 20.2 Z M9 3.8 L9 18 M15 6 L15 20.2",
    ),
  ],
  list: [
    ...shape("brown", rect(4.2, 3.6, 15.6, 18.2, 2)),
    ...shape("paper", rect(6.6, 6.8, 10.8, 12.6, 0.6), { w: 1.6 }),
    ...shape("ink", rect(8.6, 2, 6.8, 3.4, 1.2), { w: 1.6 }),
    line("M8.2 10.4 L9.3 11.6 L11 9.2 M8.2 15 L9.3 16.2 L11 13.8", {
      w: 1.6,
      color: "green",
    }),
    line("M12.6 10.6 L15.6 10.6 M12.6 15.2 L15.6 15.2", { w: 1.4 }),
  ],
  passport: [
    ...shape("teal", rect(4.6, 2.6, 15, 18.8, 1.6)),
    fill("blue", rect(4.6, 2.6, 3.4, 18.8)),
    ink("M8 2.8 L8 21.2", { w: 1.8 }),
    ...shape("yellow", star(13.8, 11.4, 4.6, 2), { w: 1.8 }),
    line("M17.6 2.8 L17.6 21.2", { w: 1.6, color: "red" }),
  ],
  me: [
    fill("red", "M1.8 9 L15.6 9 L15.6 15 L1.8 15 Z", {
      t: "rotate(-40 12 12)",
    }),
    fill("red", "M15.6 9.4 L20.6 11 L20.6 13 L15.6 14.6 Z", {
      t: "rotate(-40 12 12)",
      gap: 1.3,
    }),
    solid("paper", "M4.8 9.2 L12.6 9.2 L12.6 14.8 L4.8 14.8 Z", {
      t: "rotate(-40 12 12)",
    }),
    line("M6.4 10.6 L6.4 13.4 M11 10.6 L11 13.4", {
      w: 1.2,
      color: "red",
      t: "rotate(-40 12 12)",
    }),
    line("M4.8 9.2 L4.8 14.8 M12.6 9.2 L12.6 14.8 M15.6 9.2 L15.6 14.8", {
      w: 1.2,
      t: "rotate(-40 12 12)",
    }),
    ink("M1.8 9 L15.6 9 L20.6 11 L20.6 13 L15.6 15 L1.8 15 Z", {
      t: "rotate(-40 12 12)",
      w: 2.1,
    }),
  ],

  // ===== play =====
  slides: slideParts("yellow"),
  great_slides: [
    ...slideParts("pink").map((p) => ({
      ...p,
      t: "translate(-0.6 1.6) scale(0.92)",
    })),
    ...shape("yellow", sparkle(18.4, 5.4, 4), { w: 1.8 }),
    ...shape("yellow", sparkle(13.4, 2.8, 1.8), { w: 1.3 }),
  ],
  swings: [
    ink("M3 21.4 L5.6 5 M21 21.4 L18.4 5", { w: 2.2 }),
    line("M9.2 5.6 L9.2 15.2 M14.8 5.6 L14.8 15.2", { w: 1.3 }),
    ...shape("red", rect(3.2, 3, 17.6, 3, 1.4)),
    ...shape("blue", rect(7.6, 14.8, 8.8, 2.8, 1)),
  ],
  climbing: [
    ...shape("teal", "M4.6 21.4 L6.6 3.2 L19.6 2.6 L19 21.4 Z"),
    ...shape("red", circle(9.6, 7, 1.6), { w: 1.4 }),
    ...shape("yellow", circle(15.6, 6.6, 1.5), { w: 1.4 }),
    ...shape("pink", circle(12.6, 11.6, 1.7), { w: 1.4 }),
    ...shape("orange", circle(8.6, 15.6, 1.5), { w: 1.4 }),
    ...shape("purple", circle(15.2, 16.4, 1.6), { w: 1.4 }),
  ],
  zipline: [
    ink("M3.6 21.6 L3.6 3.6 M20.6 21.6 L20.6 10.8"),
    line("M3.6 4.8 L20.6 11.8", { w: 1.6 }),
    ...shape("yellow", rect(9.4, 6.2, 3.6, 2.6, 0.8), {
      w: 1.6,
      t: "rotate(22 11.2 7.5)",
    }),
    line("M10.4 9 L9.4 16.6 M12 9.6 L13.6 16.6", { w: 1.3 }),
    ...shape("orange", ellipse(11.5, 17.2, 3.4, 1.4), { w: 1.8 }),
  ],
  splash_pad: [
    ...shape(
      "blue",
      "M9.6 6 C9.6 6 4 12.6 4 16 A5.6 5.6 0 0 0 15.2 16 C15.2 12.6 9.6 6 9.6 6 Z",
    ),
    line("M7 15.8 A2.6 2.6 0 0 0 8.8 18.6", { w: 1.3, color: "paper" }),
    ...shape(
      "teal",
      "M17.6 2.4 C17.6 2.4 14.8 5.8 14.8 7.6 A2.8 2.8 0 0 0 20.4 7.6 C20.4 5.8 17.6 2.4 17.6 2.4 Z",
      { w: 1.8 },
    ),
    ...shape(
      "teal",
      "M19.4 12 C19.4 12 17.6 14.2 17.6 15.4 A1.8 1.8 0 0 0 21.2 15.4 C21.2 14.2 19.4 12 19.4 12 Z",
      { w: 1.6 },
    ),
  ],
  sandbox: [
    ...shape(
      "yellow",
      "M1.4 21.8 C2.6 17 7.6 15.8 12 16.4 C16.4 15.8 21.4 17 22.6 21.8 Z",
      { w: 1.8 },
    ),
    ink("M6.6 9.4 C6.6 4.4 13.2 4.4 13.2 9.4", { w: 1.8 }),
    ...shape("red", "M5 9.2 L14.8 9.2 L13.6 18.6 L6.2 18.6 Z"),
    ink("M19.8 3 L18.6 12.4", { w: 2 }),
    ...shape(
      "blue",
      "M16.6 11.8 L20.8 12.4 L20.2 16.4 C19.8 18 17.2 18 16.2 16.4 Z",
      { w: 1.8 },
    ),
  ],
  spinny: [
    ...shape("yellow", circle(12, 12, 7.2)),
    line("M12 5.2 L12 18.8 M5.2 12 L18.8 12", { w: 1.6 }),
    line("M7.2 7.2 L16.8 16.8 M16.8 7.2 L7.2 16.8", {
      w: 1.1,
      color: "orange",
    }),
    ...shape("red", circle(12, 12, 1.8), { w: 1.5 }),
    ink(
      "M15.4 2.4 C18.4 3.4 20.6 5.8 21.6 8.8 M8.6 21.6 C5.6 20.6 3.4 18.2 2.4 15.2",
      { w: 2 },
    ),
    line("M19 8.6 L21.7 9.1 L22.4 6.4 M5 15.4 L2.3 14.9 L1.6 17.6", { w: 2 }),
  ],
  accessible: [
    ...shape("blue", circle(10, 15.6, 5.6)),
    solid("paper", circle(10, 15.6, 2.8)),
    ink(circle(10, 15.6, 2.8), { w: 1.4 }),
    ...shape("ink", circle(10.4, 3.8, 1.9)),
    ink(
      "M10.4 7.2 L10.4 12.8 L15.6 12.8 L18 18.6 L20.4 17.8 M10.4 9.6 L14.6 9.6",
    ),
  ],
  sports_courts: [
    ...shape("orange", circle(12, 12, 9.2)),
    ink(
      "M12 2.8 L12 21.2 M2.8 12 L21.2 12 M5.4 5.6 C8.6 8.6 8.6 15.4 5.4 18.4 M18.6 5.6 C15.4 8.6 15.4 15.4 18.6 18.4",
      { w: 1.6 },
    ),
  ],

  // ===== littles =====
  toddler_area: [
    ...shape("brown", circle(6.2, 6.4, 3)),
    ...shape("brown", circle(17.8, 6.4, 3)),
    ...shape("brown", circle(12, 13.2, 8)),
    ...shape("yellow", ellipse(12, 16, 3.6, 2.8), { w: 1.6 }),
    solid("ink", ellipse(12, 14.8, 1.4, 1)),
    line("M12 15.6 L12 17 M10.8 17.4 C11.4 18 12.6 18 13.2 17.4", { w: 1.2 }),
    solid("ink", circle(9, 11.2, 1.1)),
    solid("ink", circle(15, 11.2, 1.1)),
  ],
  baby_swings: [
    ...shape("red", rect(3.2, 2.4, 17.6, 2.6, 1.2)),
    line("M7.2 5 L7.6 11.6 M16.8 5 L16.4 11.6", { w: 1.3 }),
    ...shape(
      "pink",
      "M5.4 11.4 L18.6 11.4 L17.6 17.6 C16.8 21.2 7.2 21.2 6.4 17.6 Z",
    ),
    solid("ink", ellipse(9.6, 17.4, 1.3, 0.9)),
    solid("ink", ellipse(14.4, 17.4, 1.3, 0.9)),
  ],
  fenced: [
    ...[2.8, 9.8, 16.8].flatMap((x) =>
      shape(
        "brown",
        `M${x} 21.4 L${x} 8 L${x + 2.2} 4.8 L${x + 4.4} 8 L${x + 4.4} 21.4 Z`,
      ),
    ),
    ...shape("brown", rect(7.2, 9.8, 2.6, 2.6), { w: 1.8 }),
    ...shape("brown", rect(14.2, 9.8, 2.6, 2.6), { w: 1.8 }),
    ...shape("brown", rect(7.2, 15.6, 2.6, 2.6), { w: 1.8 }),
    ...shape("brown", rect(14.2, 15.6, 2.6, 2.6), { w: 1.8 }),
  ],
  stroller_friendly: [
    ...shape(
      "blue",
      "M3.2 11.4 L18.2 11.4 C18.2 15.6 15.4 17.4 12 17.4 L9.2 17.4 C5.6 17.4 3.2 15.4 3.2 11.4 Z",
    ),
    ...shape("teal", "M3.2 11.4 A7.6 7.6 0 0 1 10.8 3.8 L10.8 11.4 Z"),
    ink("M18.2 11.4 L21.2 5.2 L22 5.2"),
    ...shape("paper", circle(6.8, 19.6, 2)),
    ...shape("paper", circle(15.2, 19.6, 2)),
  ],

  // ===== comfort =====
  shade: [
    fill("purple", ellipse(12, 20.4, 9, 1.8), { gap: 1.5 }),
    ...shape("brown", "M10.4 20.4 L10.8 12.6 L13.2 12.6 L13.6 20.4 Z"),
    ...shape(
      "green",
      "M7 15 C3.4 15 2.4 11 4.6 9.2 C3.6 5.4 7.4 3.2 9.8 4.4 C11.4 1.6 16 2.2 16.6 5 C20 4.8 21.8 8.6 19.8 10.8 C21.4 13.6 19 16 16.6 15 C14.6 16.6 9.8 16.6 7 15 Z",
    ),
  ],
  restrooms: [...figures(), line("M12 3 L12 21", { w: 1.4 })],
  picnic: [
    ink("M6.6 9.6 C6.6 3.4 17.4 3.4 17.4 9.6", { w: 2 }),
    ...shape("brown", "M3.4 11.8 L20.6 11.8 L18.8 21 L5.2 21 Z"),
    line(
      "M6.4 15.4 L17.6 15.4 M6.8 18.4 L17.2 18.4 M9.4 12 L9.6 21 M14.6 12 L14.4 21",
      { w: 1.1 },
    ),
    ...shape("red", rect(2.4, 9.2, 19.2, 3.4, 1)),
    solid(
      "paper",
      "M5.6 9.4 L8.4 9.4 L8.4 12.4 L5.6 12.4 Z M11.2 9.4 L14 9.4 L14 12.4 L11.2 12.4 Z M16.8 9.4 L19.6 9.4 L19.6 12.4 L16.8 12.4 Z",
      { opacity: 0.85 },
    ),
  ],
  parking: [
    ...shape("blue", rect(3, 3, 18, 18, 4)),
    line("M9.6 17.6 L9.6 6.6 L13.2 6.6 C17 6.6 17 12.4 13.2 12.4 L9.6 12.4", {
      w: 3,
      color: "paper",
    }),
  ],
  water_view: [
    ...shape("blue", "M9 20 L15.4 8.4 L22 20 Z"),
    ...shape("purple", "M2 20 L9 5 L16.2 20 Z"),
    ...shape("paper", "M6.7 9.9 L9 5 L11.3 9.9 L10 9 L9 10.4 L8 9 Z", {
      w: 1.5,
    }),
    ...shape(
      "paper",
      "M13.8 11.3 L15.4 8.4 L17 11.3 L16.2 10.8 L15.4 11.8 L14.6 10.8 Z",
      { w: 1.4 },
    ),
    line("M2.4 21.6 C6 20.6 8 22.4 12 21.4 C16 20.4 18 22.2 21.6 21.4", {
      w: 1.6,
      color: "teal",
    }),
  ],
  trail: [
    ...shape(
      "brown",
      "M6.2 3 L13 3 L13.2 11.6 L18.8 13.4 C20.8 14 21.6 15.4 21.6 17.2 L21.6 18.4 L4.6 18.4 L5.4 11.6 Z",
    ),
    ...shape(
      "ink",
      "M4.4 18.4 L21.8 18.4 L21.8 20.6 C21.8 21 21.4 21.4 21 21.4 L5.2 21.4 C4.8 21.4 4.4 21 4.4 20.6 Z",
      { w: 1.6 },
    ),
    line(
      "M9 6.4 L12.6 6 M9 9 L12.6 8.6 M13.4 12.4 L14.6 14.8 M15.8 13 L17 15.4",
      { w: 1.3, color: "yellow" },
    ),
  ],
  quiet: [
    ...shape("yellow", circle(12, 12, 9.2)),
    line("M6.8 10 C7.6 11 9 11 9.8 10 M14.2 10 C15 11 16.4 11 17.2 10", {
      w: 1.6,
    }),
    line("M8.8 15.6 C10.4 16.6 13.6 16.6 15.2 15.6", { w: 1.5 }),
    ...shape("paper", rect(10.8, 12.6, 2.6, 7.6, 1.3), { w: 1.6 }),
  ],

  // ===== dogs =====
  dog_friendly: [
    ...shape(
      "orange",
      "M12 4.4 C17 4.4 18.6 8 18.6 12.4 C18.6 17.6 15.6 20.6 12 20.6 C8.4 20.6 5.4 17.6 5.4 12.4 C5.4 8 7 4.4 12 4.4 Z",
    ),
    ...shape(
      "brown",
      "M6.8 5.4 C4 4.2 1.8 6.4 2.4 10.4 C2.8 13.4 4.6 14.2 6 13 Z",
    ),
    ...shape(
      "brown",
      "M17.2 5.4 C20 4.2 22.2 6.4 21.6 10.4 C21.2 13.4 19.4 14.2 18 13 Z",
    ),
    solid("ink", circle(9.4, 11.2, 1.1)),
    solid("ink", circle(14.6, 11.2, 1.1)),
    solid("ink", ellipse(12, 15, 1.8, 1.3)),
    ...shape(
      "pink",
      "M10.8 17.4 L13.2 17.4 L13.2 19.2 C13.2 20.4 10.8 20.4 10.8 19.2 Z",
      { w: 1.2 },
    ),
  ],
  dog_park: [
    ...shape(
      "yellow",
      "M6 9.2 C3.4 10.4 2 7.6 3.6 6 C2.6 3.6 5.6 2.2 6.6 4.4 C7.6 2.4 10.6 3.4 9.4 6.4 L14.6 11.6 L17.6 14.6 C20.6 13.4 21.6 16.4 19.6 17.4 C21.8 18.4 20.4 21.4 18 20.4 C17.6 22.4 14.4 21.8 14.8 18.8 Z",
      { t: "translate(0 0)" },
    ),
  ],

  // ===== heads up =====
  busy_road: [
    ...car("red").map((p) => ({ ...p, t: "translate(1 -2)" })),
    line("M1.6 21.4 L22.4 21.4", { w: 1.6 }),
    line("M1.4 8.6 L4 8.6 M0.8 11.4 L2.4 11.4", { w: 1.4 }),
  ],
  open_water: [
    ...shape(
      "teal",
      "M2 11.6 C4.4 8.4 7.4 8.4 9 11 C10.6 8.4 13.6 8.4 15.2 11 C16.8 8.4 19.8 8.4 22 11.6 L22 21 L2 21 Z",
    ),
    ...shape(
      "blue",
      "M2 16 C4.4 13 7.4 13 9 15.4 C10.6 13 13.6 13 15.2 15.4 C16.8 13 19.8 13 22 16 L22 21 L2 21 Z",
      { w: 1.8 },
    ),
    line("M5 5 C6.6 3.6 8.4 3.6 10 5 M13.6 4.4 C15.2 3 17 3 18.6 4.4", {
      w: 1.4,
      color: "blue",
    }),
  ],
  no_shade: [
    line(
      [0, 45, 90, 135, 180, 225, 270, 315]
        .map((a) => {
          const r = (a * Math.PI) / 180;
          const c = Math.cos(r);
          const s = Math.sin(r);
          return `M${(12 + c * 7.6).toFixed(2)} ${(12 + s * 7.6).toFixed(2)} L${(12 + c * 10.4).toFixed(2)} ${(12 + s * 10.4).toFixed(2)}`;
        })
        .join(" "),
      { w: 2.2, color: "orange" },
    ),
    ...shape("yellow", circle(12, 12, 5.4)),
    line("M9.8 11 L10.6 11 M13.4 11 L14.2 11", { w: 1.6 }),
    line("M10 14.2 C11.2 13.2 12.8 13.2 14 14.2", { w: 1.4 }),
  ],
  hot_slides: [
    ...shape(
      "red",
      "M12 21.6 C7 21.6 4.6 18.4 4.6 15 C4.6 11 7.6 9.4 7.8 5.6 C10.2 7 11 9 10.8 10.8 C12.6 8.6 12.6 5 11.4 2.4 C16.4 4.4 19.4 9.6 19.4 14.6 C19.4 18.6 16.6 21.6 12 21.6 Z",
    ),
    ...shape(
      "yellow",
      "M12 21.4 C9.6 21.4 8.4 19.8 8.4 18 C8.4 15.8 10.4 14.8 10.6 12.6 C12.4 13.6 12.8 15 12.6 16.4 C13.6 15.4 14 14.4 13.8 13.2 C15.4 14.6 15.8 16.6 15.8 18 C15.8 20 14.2 21.4 12 21.4 Z",
      { w: 1.6 },
    ),
  ],
  no_restrooms: [
    ...figures(),
    line("M3.4 3.4 L20.6 20.6", { w: 3, color: "red" }),
  ],
  goatheads: [
    ...shape(
      "yellow",
      "M10.2 8.8 C7.6 7.2 4.6 5.8 2.2 3 C3 6.6 4.8 10 7.2 12 Z",
      { w: 1.6 },
    ),
    ...shape(
      "yellow",
      "M13.8 8.8 C16.4 7.2 19.4 5.8 21.8 3 C21 6.6 19.2 10 16.8 12 Z",
      { w: 1.6 },
    ),
    ...shape("yellow", "M8.6 16 L4 20.8 L10.6 18.4 Z", { w: 1.5 }),
    ...shape("yellow", "M15.4 16 L20 20.8 L13.4 18.4 Z", { w: 1.5 }),
    ...shape(
      "brown",
      "M12 8 C15.2 8 16.8 10.2 16.6 13.2 C16.4 16.6 14.4 19.6 12 19.6 C9.6 19.6 7.6 16.6 7.4 13.2 C7.2 10.2 8.8 8 12 8 Z",
      { w: 2 },
    ),
    line(
      "M12 10.6 L12 17 M10 11.8 C10.8 13 10.8 14.6 10.2 15.8 M14 11.8 C13.2 13 13.2 14.6 13.8 15.8",
      { w: 1.1, color: "yellow" },
    ),
  ],
  windy: [
    ink(
      "M2.4 8.6 L13.6 8.6 C16.6 8.6 17 4.4 14.4 4.2 C12.8 4.1 12.2 5.4 12.6 6.4",
    ),
    ink(
      "M2.4 12.6 L18 12.6 C21.6 12.6 22 17.6 18.6 17.8 C16.8 17.9 16 16.4 16.6 15.2",
    ),
    ink("M4 16.6 L10.6 16.6", { w: 2 }),
    ...shape(
      "green",
      "M5.4 20.6 C6.4 18.2 9.4 18 10.8 19.2 C9.6 21.4 6.8 21.8 5.4 20.6 Z",
      { w: 1.4 },
    ),
  ],
  crowded: [
    ...shape("purple", circle(6.4, 7.4, 2.8), { w: 1.9 }),
    ...shape(
      "purple",
      "M1.6 17.4 C1.6 13 3.6 11.4 6.4 11.4 C9.2 11.4 10 12.6 10.4 14 L8 17.4 Z",
      { w: 1.9 },
    ),
    ...shape("teal", circle(17.6, 7.4, 2.8), { w: 1.9 }),
    ...shape(
      "teal",
      "M22.4 17.4 C22.4 13 20.4 11.4 17.6 11.4 C14.8 11.4 14 12.6 13.6 14 L16 17.4 Z",
      { w: 1.9 },
    ),
    ...shape("orange", circle(12, 9.6, 3.4)),
    ...shape(
      "orange",
      "M5.6 21.6 C5.6 16.6 8.4 14.4 12 14.4 C15.6 14.4 18.4 16.6 18.4 21.6 Z",
    ),
  ],
  broken: [
    ...shape(
      "blue",
      "M8.8 10.2 L20.8 10.2 A1.8 1.8 0 0 1 20.8 13.8 L8.8 13.8 A4.6 4.6 0 0 1 0.8 13.4 L5 13.4 L5 10.6 L0.8 10.6 A4.6 4.6 0 0 1 8.8 10.2 Z",
      { t: "rotate(-45 12 12)", w: 2 },
    ),
  ],
  messy: [
    ...shape(
      "brown",
      "M9 13.4 C9 10.8 11.6 10 14.4 10.4 C17.6 10.8 20.6 12.4 21.8 15.2 C19.4 15.2 18.6 16 17.6 17.4 C15.6 19.6 9 19.4 9 13.4 Z",
    ),
    ...shape(
      "ink",
      "M5.4 4.4 C6.8 3 9 3.4 9.4 5.2 L10.4 12.4 L8.2 13 L7.2 7 C6.6 6.2 6 6.6 5.6 6.4 Z",
      { w: 1.6 },
    ),
    ...shape("orange", "M5.6 4.6 L2.2 5.6 L5.6 6.6 Z", { w: 1.3 }),
    solid("paper", "M6.8 6.2 C7.6 5.6 8.6 6.2 8.4 7.2 Z"),
    line("M13.6 19.2 L13 21.6 L11.6 21.6 M16 19 L16.4 21.6 L15 21.6", {
      w: 1.4,
      color: "orange",
    }),
    line("M13 14 C14.4 15.2 16.6 15.2 18 14", { w: 1.1 }),
  ],
  old_equipment: [
    ink(
      "M2.6 2.6 L21.4 21.4 M2.6 2.6 L12.4 21.6 M2.6 2.6 L21.6 12.4 M2.6 2.6 L4 21.6 M2.6 2.6 L21.6 4",
      { w: 1.2 },
    ),
    ink(
      "M7.2 2.8 C7.2 5 6 6.6 3.6 7.2 M11.6 2.8 C11.4 7.4 8.6 10.6 4 11.6 M16.4 3.2 C16.4 9.8 11.6 15.4 4.4 16.6 M21.2 4.4 C21 13.6 14.6 20.4 4.8 21.4",
      { w: 1.6 },
    ),
    line("M17.4 15 L17.4 17.4", { w: 1.1 }),
    ...shape("purple", circle(17.4, 18.6, 1.6), { w: 1.3 }),
  ],

  // ===== play types + cross-offs =====
  playground: [
    ink("M5.4 21.4 L5.4 9.6 M12.6 21.4 L12.6 9.6"),
    ...shape("red", "M3.2 10 L9 3 L14.8 10 Z"),
    ...shape("brown", rect(4.6, 13, 8.8, 2.4, 0.6), { w: 1.8 }),
    ...shape(
      "yellow",
      "M12.6 13 L14.4 13 C17.6 13 18.2 18.6 21.8 18.6 L21.8 21.4 C16.6 21.4 16.2 15.8 12.6 15.8 Z",
      { w: 1.9 },
    ),
  ],
  nature: [
    ...shape(
      "brown",
      "M4.8 10.2 L4.8 18.4 C4.8 21.6 19.2 21.6 19.2 18.4 L19.2 10.2 Z",
    ),
    ...shape("yellow", ellipse(12, 10.2, 7.2, 2.8)),
    ink(ellipse(12, 10.2, 3.6, 1.2), { w: 1.2 }),
    ink("M12 7.4 C12 5.4 12.6 4 13.6 3.4", { w: 1.6 }),
    ...shape(
      "green",
      "M13.6 3.4 C15 1.6 18.6 1.6 19.6 3 C18 4.8 15.2 5 13.6 3.4 Z",
      { w: 1.4 },
    ),
  ],
  park: [
    ...shape("brown", rect(10.8, 17.6, 2.4, 4, 0.4), { w: 1.8 }),
    ...shape(
      "green",
      "M12 2 L6.6 9 L9.2 9 L4.6 14.4 L7.6 14.4 L3.4 18.2 L20.6 18.2 L16.4 14.4 L19.4 14.4 L14.8 9 L17.4 9 Z",
    ),
  ],
  closed: [
    ink("M5.4 13.6 L3.6 21.6 M18.6 13.6 L20.4 21.6"),
    ...shape("orange", rect(2.2, 7.4, 19.6, 6.4, 1)),
    solid(
      "paper",
      "M5.2 7.6 L8.4 7.6 L5.6 13.6 L2.4 13.6 Z M11.2 7.6 L14.4 7.6 L11.6 13.6 L8.4 13.6 Z M17.2 7.6 L20.4 7.6 L17.6 13.6 L14.4 13.6 Z",
    ),
    ink(rect(2.2, 7.4, 19.6, 6.4, 1)),
    ...shape("yellow", circle(6, 4.4, 1.8), { w: 1.6 }),
    ...shape("yellow", circle(18, 4.4, 1.8), { w: 1.6 }),
  ],
  private: [
    ink("M7.6 10.6 L7.6 7.4 C7.6 1.8 16.4 1.8 16.4 7.4 L16.4 10.6", { w: 2.6 }),
    ...shape("yellow", rect(4.4, 10.4, 15.2, 11.2, 2.2)),
    solid(
      "ink",
      "M12 13.2 A1.8 1.8 0 0 1 13 16.4 L13.4 18.8 L10.6 18.8 L11 16.4 A1.8 1.8 0 0 1 12 13.2 Z",
    ),
  ],
  safe: [
    ...shape(
      "green",
      "M12 2.4 C14.6 4 17.4 4.8 20.4 4.8 C20.4 13.4 17.6 18.6 12 21.6 C6.4 18.6 3.6 13.4 3.6 4.8 C6.6 4.8 9.4 4 12 2.4 Z",
    ),
    line("M8.2 12 L11 14.8 L15.8 9.4", { w: 2.4, color: "paper" }),
  ],

  // ===== actions =====
  directions: car("blue").map((p) => ({ ...p, t: "translate(0 -1)" })),
  // Two sneaker prints, one step ahead of the other: a short walk.
  footprints: [
    ...shape(
      "orange",
      "M7.2 2.6 C9.5 2.6 10.3 5 10.1 7.8 C9.9 10 9.1 11.4 7.3 11.4 C5.5 11.4 4.5 10 4.5 7.6 C4.5 4.8 5.2 2.6 7.2 2.6 Z",
    ),
    ...shape("orange", ellipse(7.4, 14.2, 2.1, 1.7)),
    ...shape(
      "orange",
      "M16.8 8.6 C19.1 8.6 19.7 11 19.5 13.8 C19.3 16 18.5 17.4 16.7 17.4 C14.9 17.4 13.9 16 13.9 13.6 C13.9 10.8 14.7 8.6 16.8 8.6 Z",
    ),
    ...shape("orange", ellipse(16.8, 20.2, 2.1, 1.6)),
  ],
  peek: [
    ...shape("paper", ellipse(7.6, 12, 4.6, 6.4)),
    ...shape("paper", ellipse(16.6, 12, 4.6, 6.4)),
    solid("blue", circle(9.4, 13.2, 2.4)),
    solid("blue", circle(18.4, 13.2, 2.4)),
    solid("ink", circle(9.8, 13.4, 1.2)),
    solid("ink", circle(18.8, 13.4, 1.2)),
  ],
  pin: [
    ...shape(
      "red",
      "M12 22 C12 22 4.4 14.4 4.4 9.4 A7.6 7.6 0 0 1 19.6 9.4 C19.6 14.4 12 22 12 22 Z",
    ),
    ...shape("paper", circle(12, 9.4, 2.8), { w: 1.8 }),
  ],
  stamp: [
    ...shape("red", circle(12, 5, 3)),
    ...shape("red", rect(10.4, 7.6, 3.2, 4.4, 0.4), { w: 1.8 }),
    ...shape("brown", rect(4.6, 11.8, 14.8, 4.6, 1.2)),
    ...shape("ink", rect(5.4, 16.4, 13.2, 1.8, 0.4), { w: 1.4 }),
    line("M4 21.4 L7 21.4 M9.4 21.4 L14.6 21.4 M17 21.4 L20 21.4", {
      w: 1.8,
      color: "red",
    }),
  ],
  camera: [
    ...shape("blue", rect(7.8, 4.2, 6.4, 3.6, 1)),
    ...shape("blue", rect(2.4, 6.6, 19.2, 13.6, 3)),
    ...shape("paper", circle(12, 13.4, 4.6)),
    ...shape("teal", circle(12, 13.4, 2.2), { w: 1.4 }),
    ...shape("yellow", circle(18.2, 9.6, 1.2), { w: 1.2 }),
  ],
  video: [
    ...shape("purple", circle(6.6, 5.6, 2.8), { w: 1.9 }),
    ...shape("purple", circle(12.6, 5.6, 2.8), { w: 1.9 }),
    ...shape("red", rect(2.4, 9, 13.6, 10.4, 2)),
    ...shape("orange", "M16 12 L21.6 9 L21.6 19.4 L16 16.4 Z"),
    solid("paper", circle(5.8, 12.2, 1)),
  ],
  photo: [
    ...shape("brown", rect(2.6, 3.6, 18.8, 16.8, 1.4)),
    ...shape("paper", rect(5.2, 6.2, 13.6, 11.6, 0.4), { w: 1.4 }),
    fill(
      "green",
      "M5.4 17.6 L5.4 14 C8 11.4 10.4 12 12.4 14 C14.4 12.6 16.8 12.8 18.6 14.4 L18.6 17.6 Z",
      { gap: 1.4 },
    ),
    ...shape("yellow", circle(15.4, 9.4, 1.6), { w: 1.2 }),
  ],
  share: [
    fill("teal", rect(4.8, 9.6, 14.4, 11.6, 1.4)),
    ink(
      "M8.4 9.6 L6.2 9.6 C5.4 9.6 4.8 10.2 4.8 11 L4.8 19.8 C4.8 20.6 5.4 21.2 6.2 21.2 L17.8 21.2 C18.6 21.2 19.2 20.6 19.2 19.8 L19.2 11 C19.2 10.2 18.6 9.6 17.8 9.6 L15.6 9.6",
    ),
    ink("M12 15.4 L12 2.6 M8 6.4 L12 2.4 L16 6.4", { w: 2.4 }),
  ],
  link: [
    fill(
      "pink",
      rect(1.6, 8.4, 12.4, 7.2, 3.6) + " " + rect(4.4, 11, 6.8, 2, 1),
      { t: "rotate(-45 12 12) translate(-1.6 0)", gap: 1.4 },
    ),
    ink(rect(1.6, 8.4, 12.4, 7.2, 3.6), {
      t: "rotate(-45 12 12) translate(-1.6 0)",
      w: 1.9,
    }),
    ink(rect(4.4, 11, 6.8, 2, 1), {
      t: "rotate(-45 12 12) translate(-1.6 0)",
      w: 1.5,
    }),
    fill(
      "blue",
      rect(10, 8.4, 12.4, 7.2, 3.6) + " " + rect(12.8, 11, 6.8, 2, 1),
      { t: "rotate(-45 12 12) translate(1.6 0)", gap: 1.4 },
    ),
    ink(rect(10, 8.4, 12.4, 7.2, 3.6), {
      t: "rotate(-45 12 12) translate(1.6 0)",
      w: 1.9,
    }),
    ink(rect(12.8, 11, 6.8, 2, 1), {
      t: "rotate(-45 12 12) translate(1.6 0)",
      w: 1.5,
    }),
  ],
  copy: [
    ...shape("yellow", rect(3, 2.8, 12.4, 14.4, 1.6)),
    ...shape("paper", rect(8.6, 6.8, 12.4, 14.4, 1.6)),
    line("M11.6 11 L18 11 M11.6 14 L18 14 M11.6 17 L15.6 17", { w: 1.3 }),
  ],
  qr: [
    ...shape("paper", rect(2.6, 2.6, 7.6, 7.6, 1), { w: 2 }),
    ...shape("paper", rect(13.8, 2.6, 7.6, 7.6, 1), { w: 2 }),
    ...shape("paper", rect(2.6, 13.8, 7.6, 7.6, 1), { w: 2 }),
    solid("red", rect(4.9, 4.9, 3, 3, 0.5)),
    solid("blue", rect(16.1, 4.9, 3, 3, 0.5)),
    solid("green", rect(4.9, 16.1, 3, 3, 0.5)),
    solid(
      "ink",
      [
        rect(13.6, 13.6, 2.6, 2.6, 0.4),
        rect(18.8, 13.6, 2.6, 2.6, 0.4),
        rect(16.2, 16.2, 2.6, 2.6, 0.4),
        rect(13.6, 18.8, 2.6, 2.6, 0.4),
        rect(18.8, 18.8, 2.6, 2.6, 0.4),
        rect(10.8, 2.8, 2.2, 2.2, 0.4),
        rect(10.8, 11, 2.2, 2.2, 0.4),
        rect(2.8, 11, 2.2, 2.2, 0.4),
      ].join(" "),
    ),
  ],
  star: shape("yellow", star(12, 12.6, 10, 4.4)),
  warning: [
    ...shape(
      "yellow",
      "M10.4 3.6 C11.1 2.4 12.9 2.4 13.6 3.6 L21.6 18.4 C22.2 19.6 21.4 21 20 21 L4 21 C2.6 21 1.8 19.6 2.4 18.4 Z",
    ),
    line("M12 8.4 L12 14.2", { w: 2.6 }),
    solid("ink", circle(12, 17.6, 1.4)),
  ],
  undo: [
    ink(
      "M4.6 9.4 L15 9.4 C18.6 9.4 20.6 11.8 20.6 14.8 C20.6 17.8 18.6 20.2 15 20.2 L8.6 20.2",
    ),
    ink("M8.6 4.8 L4 9.4 L8.6 14", { w: 2.4 }),
  ],
  plus: [ink("M12 4 L12 20 M4 12 L20 12", { w: 2.8 })],
  close: [ink("M5.4 5.4 L18.6 18.6 M18.6 5.4 L5.4 18.6", { w: 2.8 })],
  check: shape(
    "green",
    "M2.8 12.6 L6.2 9.2 L10 13 L18.2 3.8 L21.6 7.2 L10 19.8 Z",
  ),
  search: [
    ...shape("red", rect(13.6, 13.6, 9.4, 3.8, 1.8), {
      t: "rotate(45 18.3 15.5)",
    }),
    ...shape("teal", circle(9.8, 9.8, 6.6)),
    solid(
      "paper",
      "M6 8.6 A4.2 4.2 0 0 1 8.8 5.8 L9.2 7.2 A2.8 2.8 0 0 0 7.4 9 Z",
      { opacity: 0.9 },
    ),
  ],
  near_me: shape("blue", "M2.8 10.8 L21 3 L13.2 21.2 L11.4 12.6 Z"),
  shuffle: [
    ink("M2.6 6.8 L6 6.8 C11.6 6.8 12.4 17.2 18 17.2 L20.6 17.2"),
    ink(
      "M2.6 17.2 L6 17.2 C8.4 17.2 9.6 15.4 10.6 13.4 M13.4 10.6 C14.4 8.6 15.6 6.8 18 6.8 L20.6 6.8",
    ),
    ink("M17.6 3.6 L21 6.8 L17.6 10 M17.6 14 L21 17.2 L17.6 20.4", { w: 2.2 }),
  ],
  filter: [
    ink("M3 6 L21 6 M3 12 L21 12 M3 18 L21 18", { w: 2 }),
    ...shape("red", circle(8, 6, 2.4), { w: 1.8 }),
    ...shape("yellow", circle(15.6, 12, 2.4), { w: 1.8 }),
    ...shape("blue", circle(10, 18, 2.4), { w: 1.8 }),
  ],
  sound_on: [
    ...speaker(),
    ink(
      "M14.6 9 C16 10.6 16 13.4 14.6 15 M17.4 6.2 C20.4 9.4 20.4 14.6 17.4 17.8",
      { w: 2.1 },
    ),
  ],
  sound_off: [...speaker(), ink("M15 9 L21 15 M21 9 L15 15", { w: 2.3 })],
  trophy: [
    ink(
      "M6.4 5.4 L3.6 5.4 C3 9.6 4.6 11.6 7.4 11.8 M17.6 5.4 L20.4 5.4 C21 9.6 19.4 11.6 16.6 11.8",
      { w: 2 },
    ),
    ...shape(
      "yellow",
      "M6 3 L18 3 L18 7.6 C18 11.6 15.4 14 12 14 C8.6 14 6 11.6 6 7.6 Z",
    ),
    ...shape("yellow", "M10.6 14 L13.4 14 L13.8 17.4 L10.2 17.4 Z", { w: 1.8 }),
    ...shape("brown", rect(6.8, 17.4, 10.4, 3.8, 1)),
    ...shape("paper", star(12, 7.8, 2.4, 1.1), { w: 1.1 }),
  ],
  party: [
    ...shape("purple", "M2.6 21.4 L7.6 8.4 L15.6 16.4 Z"),
    line("M5.6 13.6 L10.4 18.4 M4.2 17.4 L6.6 19.8", {
      w: 1.6,
      color: "yellow",
    }),
    line(
      "M11 6.4 C11.4 4.6 10 3.6 11.2 2.2 M15.2 8.4 C17 6.6 19 8.4 20.6 6.6 M17.6 12.4 C19 12 20.4 13 21.8 12.2",
      { w: 1.8, color: "pink" },
    ),
    solid("blue", rect(15, 2.4, 2.2, 2.2, 0.4)),
    solid("green", circle(20.2, 3.2, 1.2)),
    solid("orange", circle(13.6, 11.2, 1.1)),
    solid("red", rect(19.4, 16.8, 2, 2, 0.4)),
  ],
  confetti: [
    ...(
      [
        ["red", 4.4, 5.4, 20],
        ["blue", 15.4, 3.4, -30],
        ["green", 9.6, 11, 40],
        ["yellow", 18.6, 10.6, 10],
        ["purple", 5.2, 17, -20],
        ["orange", 13.6, 18.4, 60],
        ["pink", 19.6, 18.6, -45],
      ] as const
    ).map(([c, x, y, a]) =>
      solid(c, rect(x - 1.6, y - 1, 3.2, 2, 0.4), {
        t: `rotate(${a} ${x} ${y})`,
      }),
    ),
    line(
      "M9 4.4 C10 3 11.4 4.6 12.4 3.2 M2.8 11.6 C4.2 10.6 5.4 12.4 6.6 11.2 M16.8 14 C18 13 19.4 14.4 20.6 13.4",
      { w: 1.6, color: "teal" },
    ),
    line("M8.6 20.6 C9.6 19.4 11 20.8 11.8 19.6", { w: 1.6, color: "pink" }),
  ],
  sparkles: [
    ...shape("yellow", sparkle(10, 13, 8), { w: 2 }),
    ...shape("orange", sparkle(18.6, 5.4, 3.4), { w: 1.6 }),
    ...shape("pink", sparkle(19, 18.4, 2.4), { w: 1.4 }),
  ],
  calendar: [
    ...shape("paper", rect(3, 4.6, 18, 16.8, 2)),
    fill("red", "M3 6.6 Q3 4.6 5 4.6 L19 4.6 Q21 4.6 21 6.6 L21 9.6 L3 9.6 Z"),
    ink(rect(3, 4.6, 18, 16.8, 2)),
    ink("M3 9.6 L21 9.6", { w: 1.8 }),
    ink("M7.6 2.4 L7.6 6.4 M16.4 2.4 L16.4 6.4", { w: 2.4 }),
    solid(
      "ink",
      [
        circle(7.4, 13.4, 0.9),
        circle(12, 13.4, 0.9),
        circle(7.4, 17.4, 0.9),
        circle(12, 17.4, 0.9),
      ].join(" "),
    ),
    ink(ellipse(16.6, 15.4, 2.6, 2.4), { w: 1.6, color: "blue" }),
  ],
  edit: [
    ...shape("yellow", "M5.6 9.2 L16 9.2 L16 14.8 L5.6 14.8 Z", {
      t: "rotate(-45 12 12)",
    }),
    ...shape(
      "pink",
      "M2.4 9.2 L5.6 9.2 L5.6 14.8 L2.4 14.8 C1.6 14.8 1.4 14 1.4 12 C1.4 10 1.6 9.2 2.4 9.2 Z",
      { t: "rotate(-45 12 12)" },
    ),
    ...shape("paper", "M16 9.2 L21.6 12 L16 14.8 Z", {
      t: "rotate(-45 12 12)",
      w: 2,
    }),
    solid("ink", "M19.6 11 L21.8 12 L19.6 13 Z", { t: "rotate(-45 12 12)" }),
    line("M5.6 12 L16 12", { w: 1, t: "rotate(-45 12 12)" }),
  ],
  trash: [
    ...shape("teal", "M5 7.6 L19 7.6 L17.6 21.2 L6.4 21.2 Z"),
    line("M9.6 10.6 L10 18.4 M14.4 10.6 L14 18.4", { w: 1.5 }),
    ...shape("teal", rect(3, 4.8, 18, 2.8, 1), { w: 2 }),
    ink("M9.4 4.8 L9.8 2.6 L14.2 2.6 L14.6 4.8", { w: 1.8 }),
  ],
  book: [
    fill(
      "blue",
      "M12 7 C9 5 5 5 2 6 L2 20.4 C5 19.4 9 19.4 12 21.4 C15 19.4 19 19.4 22 20.4 L22 6 C19 5 15 5 12 7 Z",
    ),
    ink(
      "M2 6.6 L2 20.4 C5 19.4 9 19.4 12 21.4 C15 19.4 19 19.4 22 20.4 L22 6.6",
      { w: 2 },
    ),
    ...shape(
      "paper",
      "M12 6.2 C9.4 4 6 3.6 3.6 4.4 L3.6 18.2 C6.4 17.6 9.4 17.8 12 19.6 C14.6 17.8 17.6 17.6 20.4 18.2 L20.4 4.4 C18 3.6 14.6 4 12 6.2 Z",
    ),
    ink("M12 6.2 L12 19.6", { w: 1.8 }),
    line(
      "M5.6 8.4 C7 8 8.6 8.2 10 8.8 M5.6 11.6 C7 11.2 8.6 11.4 10 12 M14 8.8 C15.4 8.2 17 8 18.4 8.4 M14 12 C15.4 11.4 17 11.2 18.4 11.6",
      { w: 1.1 },
    ),
  ],
  home: [
    ...shape("yellow", "M4.6 10.8 L19.4 10.8 L19.4 21.2 L4.6 21.2 Z"),
    ...shape("red", "M2.2 11.8 L12 2.8 L21.8 11.8 Z"),
    ...shape("blue", rect(9.8, 14.4, 4.4, 6.8, 0.8), { w: 1.8 }),
    ...shape("paper", rect(15.4, 13.4, 2.6, 2.6, 0.3), { w: 1.4 }),
  ],
  mail: [
    // The crayon fill sits a little inside the outline, so its hatch never
    // spills past the envelope's edge.
    fill("pink", rect(3.4, 6.4, 17.2, 11.8, 1.2)),
    ink(rect(2.4, 5.4, 19.2, 13.8, 1.6)),
    ink("M3 6.4 L12 13.2 L21 6.4", { w: 2 }),
    ...shape(
      "red",
      "M12 18.6 C9.6 16.8 8.4 15.6 8.4 14.2 C8.4 12.6 10.6 12 12 13.6 C13.4 12 15.6 12.6 15.6 14.2 C15.6 15.6 14.4 16.8 12 18.6 Z",
      { w: 1.5 },
    ),
  ],
  phone: [
    ...shape("green", rect(6, 2, 12, 20, 2.6)),
    ...shape("paper", rect(7.9, 4.6, 8.2, 13, 0.6), { w: 1.4 }),
    solid("ink", circle(12, 19.8, 0.95)),
    line("M12 7.4 L12 14.2 M9.4 11.6 L12 14.4 L14.6 11.6", {
      w: 1.6,
      color: "blue",
    }),
  ],
  rain: [
    ...shape(
      "blue",
      "M6.6 14.8 C4 14.8 2.4 13.2 2.4 11.2 C2.4 9.2 4 7.8 6 7.9 C6.6 5.2 9 3.4 11.8 3.4 C14.6 3.4 16.8 5.3 17.3 7.8 C19.8 7.8 21.6 9.4 21.6 11.4 C21.6 13.3 20 14.8 17.8 14.8 Z",
    ),
    line("M7.6 17.2 L6.6 20.6 M12.4 17.2 L11.4 21.4 M17.2 17.2 L16.2 20.6", {
      w: 2.2,
      color: "teal",
    }),
  ],
  heart: shape("red", HEART),
  /** Not saved yet: the heart's outline, nothing colored in. */
  heart_empty: [ink(HEART)],
  ticket: [
    ...shape(
      "orange",
      "M2.4 6 L21.6 6 L21.6 9.6 C20 9.6 19.2 10.8 19.2 12 C19.2 13.2 20 14.4 21.6 14.4 L21.6 18 L2.4 18 L2.4 14.4 C4 14.4 4.8 13.2 4.8 12 C4.8 10.8 4 9.6 2.4 9.6 Z",
    ),
    line("M15.6 6.6 L15.6 17.4", { w: 1.4, dash: "1.4 1.6" }),
    ...shape("yellow", star(9.6, 12, 3.4, 1.5), { w: 1.4 }),
  ],
  crown: [
    ...shape(
      "yellow",
      "M2.6 7.6 L7.4 12 L12 4.4 L16.6 12 L21.4 7.6 L19.6 18.6 L4.4 18.6 Z",
    ),
    ...shape("yellow", rect(4.2, 18.4, 15.6, 2.8, 0.6), { w: 1.8 }),
    solid("red", circle(12, 14.6, 1.4)),
    solid("blue", circle(7.4, 15.2, 1.1)),
    solid("green", circle(16.6, 15.2, 1.1)),
  ],
  // A mug with steam (park pairings: coffee and cafes).
  cup: [
    line("M8.2 2.6 C7 4 9.4 5 8.2 6.6 M12 2.2 C10.8 3.6 13.2 4.6 12 6.2", {
      w: 1.4,
      color: "brown",
    }),
    ...shape(
      "orange",
      "M4.2 8.4 L17 8.4 L16 18.4 C15.8 20.2 14.6 21 13 21 L8.2 21 C6.6 21 5.4 20.2 5.2 18.4 Z",
    ),
    ink("M16.8 10.6 C21.4 10.2 21.4 16.2 16.2 16.4", { w: 2 }),
    solid("paper", "M6.8 10.6 L14.4 10.6 L14.2 12 L7 12 Z", { opacity: 0.7 }),
  ],
  // A food truck with a serving window and an awning.
  food_truck: [
    ...shape("teal", "M2 6.4 L16.4 6.4 L16.4 18 L2 18 Z"),
    ...shape("yellow", "M16.4 9.6 L19.6 9.6 L22 13.4 L22 18 L16.4 18 Z"),
    ...shape("paper", rect(4.2, 8.6, 9.8, 4.4, 0.6), { w: 1.4 }),
    ...shape("red", "M3.4 8.2 L14.8 8.2 L14 10 L4.2 10 Z", { w: 1.2 }),
    solid("paper", "M17.4 10.8 L19.2 10.8 L20.6 13 L17.4 13 Z", {
      opacity: 0.85,
    }),
    ...shape("ink", circle(6.2, 18.6, 2.1), { w: 1.4 }),
    ...shape("ink", circle(18, 18.6, 2.1), { w: 1.4 }),
    solid("paper", circle(6.2, 18.6, 0.8)),
    solid("paper", circle(18, 18.6, 0.8)),
  ],
  // A little steam engine (Al Moody's climb-on train; reels).
  train: [
    line("M4.4 3 C5.4 1.8 7.4 1.8 8.4 3", { w: 1.3 }),
    solid("ink", "M5 4.2 L7.8 4.2 L7.3 9.8 L5.5 9.8 Z"),
    ...shape("red", rect(9.8, 4, 7, 6.2, 0.4), { w: 1.8 }),
    solid("paper", rect(11.5, 5.4, 3.6, 2.6, 0.4)),
    ...shape("red", "M2.6 9.8 L19 9.8 L21.4 13.2 L21.4 17 L2.6 17 Z", {
      w: 2,
    }),
    solid("yellow", "M3.4 12.6 L20.6 12.6 L20.6 14.2 L3.4 14.2 Z"),
    solid("blue", circle(7, 18.4, 2.4)),
    solid("blue", circle(16.4, 18.4, 2.4)),
    ink(circle(7, 18.4, 2.4), { w: 1.5 }),
    ink(circle(16.4, 18.4, 2.4), { w: 1.5 }),
    solid("ink", circle(7, 18.4, 0.7)),
    solid("ink", circle(16.4, 18.4, 0.7)),
    ink("M21.4 17 L22.8 19.6", { w: 1.8 }),
  ],
  // A swim ring (park pairings: an indoor pool; drops read as rain).
  swim_ring: [
    ...shape("red", circle(12, 12, 9.4)),
    ...shape("paper", circle(12, 12, 4.4), { w: 2 }),
    solid("paper", "M10.6 2.8 L13.4 2.8 L13.2 7.6 L10.8 7.6 Z"),
    solid("paper", "M10.8 16.4 L13.2 16.4 L13.4 21.2 L10.6 21.2 Z"),
    solid("paper", "M2.8 10.6 L7.6 10.8 L7.6 13.2 L2.8 13.4 Z"),
    solid("paper", "M16.4 10.8 L21.2 10.6 L21.2 13.4 L16.4 13.2 Z"),
  ],
  // A cupcake with sprinkles (park pairings: bakeries and treats).
  cupcake: [
    ...shape(
      "pink",
      "M4.6 11.4 C3.4 8.6 5.6 6.8 8 7.2 C8.6 4.4 12 3.2 14.2 5 C16.4 4.8 19.6 6.6 19.2 9.6 C20.8 10.6 20 12.6 19.2 12.8 L4.8 12.8 C4 12.6 3.8 11.8 4.6 11.4 Z",
    ),
    ...shape("blue", "M5.2 12.8 L18.8 12.8 L17.2 21.2 L6.8 21.2 Z"),
    line("M9 13.2 L9.6 20.8 M12 13.2 L12 20.8 M15 13.2 L14.4 20.8", {
      w: 1.1,
    }),
    solid("red", circle(12, 3.6, 1.4)),
    solid("yellow", rect(8.4, 9, 1.6, 0.8, 0.3)),
    solid("green", rect(13.6, 8.2, 1.6, 0.8, 0.3)),
    solid("purple", rect(11, 10.6, 1.6, 0.8, 0.3)),
  ],
  // Toy blocks, two stacked and one on top with brick studs (LEGO, block
  // and build events).
  blocks: [
    ...shape("red", rect(2.4, 13, 9, 8.4, 0.8), { w: 2 }),
    ...shape("blue", rect(12.6, 13, 9, 8.4, 0.8), { w: 2 }),
    ...shape("yellow", rect(6.8, 5.2, 10.4, 7.8, 0.8), { w: 2 }),
    ...shape("yellow", rect(8.4, 2.6, 2.8, 2.6, 0.5), { w: 1.6 }),
    ...shape("yellow", rect(12.8, 2.6, 2.8, 2.6, 0.5), { w: 1.6 }),
    line(rect(4.6, 15.2, 4.6, 4, 0.4), { w: 1 }),
    line(rect(14.8, 15.2, 4.6, 4, 0.4), { w: 1 }),
  ],
  arrow_left: [
    ink("M20.6 12 L4 12"),
    ink("M10.6 5.4 L3.8 12 L10.6 18.6", { w: 2.4 }),
  ],
  arrow_right: [
    ink("M3.4 12 L20 12"),
    ink("M13.4 5.4 L20.2 12 L13.4 18.6", { w: 2.4 }),
  ],
} satisfies Record<string, Part[]>;

/** Alternate names for the same drawing. */
export const ALIASES = {
  flame: "hot_slides",
  mountains: "water_view",
  car: "directions",
  eyes: "peek",
  heads_up: "warning",
  pencil: "edit",
  crayon: "me",
  wheel: "spin",
  location: "near_me",
  tree: "park",
  sun: "no_shade",
  lock: "private",
  bone: "dog_park",
  goose: "messy",
  wrench: "broken",
  teddy: "toddler_area",
} as const satisfies Record<string, keyof typeof DRAWINGS>;
