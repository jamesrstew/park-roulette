import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";
import { alertLater } from "@/lib/alerts";
import { loadParks, sentIssue, weatherIssue } from "./data";
import type { Issue } from "./issue";
import type { Plan } from "./plan-types";
import { renderTextCard, type TextCardInput } from "@/components/news/TextCard";
import { handFont } from "@/components/me/og-card";
import { photoCreditLine } from "./issue-preview";
import {
  PREVIEW_MAX_BYTES,
  photoUri,
  previewInput,
  previewJpeg,
  toJpeg,
} from "./preview-image";

/**
 * The issue's preview picture, rendered ONCE and kept as a static JPEG in
 * our (private) Blob store at news/previews/{date}.jpg. The page's
 * og:image serves those bytes through /newsletter/{date}/preview.jpg (the
 * store is private, so link-preview fetchers need our door), and the CDN
 * caches them for good. Stored only on Vercel; locally every request
 * renders. The Friday text's picture is its own card (storeCard, below).
 */

export const previewPath = (issueDate: string) =>
  `news/previews/${issueDate}.jpg`;

const canStore = () =>
  process.env.VERCEL === "1" && !!process.env.BLOB_READ_WRITE_TOKEN;

/** The stored JPEG, or null. */
export async function storedPreview(issueDate: string): Promise<Buffer | null> {
  if (!canStore()) return null;
  const blob = await get(previewPath(issueDate), { access: "private" }).catch(
    () => null,
  );
  if (!blob?.stream) return null;
  return Buffer.from(await new Response(blob.stream).arrayBuffer());
}

/** Draw the picture: `complete` is false when the park photo didn't load. */
export async function renderPreview(issue: Issue, plan: Plan | null) {
  const slug = issue.wheel_pick.park;
  const park = (await loadParks()).find((p) => p.slug === slug);
  const wanted = issue.wheel_pick.photo?.src;
  const photo = await photoUri(wanted);
  const input = previewInput(issue, plan, park?.name ?? slug, photo);
  return { jpeg: await previewJpeg(input), complete: !wanted || !!photo };
}

/**
 * The picture for an issue that went out: the stored file, or render it
 * now and store it (only a complete one; a missing photo is retried).
 */
export async function sentPreview(
  issueDate: string,
): Promise<{ jpeg: Buffer; stored: boolean } | null> {
  const sent = await sentIssue(issueDate);
  if (!sent) return null;
  const kept = await storedPreview(issueDate);
  if (kept) return { jpeg: kept, stored: true };
  const { jpeg, complete } = await renderPreview(sent.issue, sent.plan);
  if (complete && canStore()) {
    try {
      await put(previewPath(issueDate), jpeg, {
        access: "private",
        contentType: "image/jpeg",
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      return { jpeg, stored: true };
    } catch (e) {
      // Two renders at once: the first one stored wins; same picture.
      if (/already exists/i.test((e as Error)?.message ?? ""))
        return { jpeg: (await storedPreview(issueDate)) ?? jpeg, stored: true };
      alertLater({
        key: `news:preview:${issueDate}`,
        subject: "Issue preview picture didn't save",
        text: `Saving news/previews/${issueDate}.jpg to Blob failed (${(e as Error)?.name}). Pages still render it each time.`,
        everyMinutes: 24 * 60,
      });
    }
  }
  return { jpeg, stored: false };
}

/** A draft's picture, for the dry run (never stored). */
export async function draftPreview(issueDate: string) {
  const found = await weatherIssue(issueDate);
  if (!found || found.frozen) return null;
  return (await renderPreview(found.issue, found.plan)).jpeg;
}

// --- The Friday text's picture -----------------------------------------------

/** The card's input, as the sender hands it over (no dates, no photo). */
export type CardInput = Omit<TextCardInput, "weekend" | "photo" | "days"> & {
  days: Omit<TextCardInput["days"][number], "label">[];
};

/**
 * A card's file name: a hash of everything drawn on it, so a card never
 * changes under its address (the route caches it for good) and a dry
 * run's card can't stand in for the real week's.
 */
export function cardKey(issueDate: string, card: CardInput, photo?: string) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: CARD_VERSION,
        issueDate,
        card,
        photo: photo ?? null,
      }),
    )
    .digest("hex")
    .slice(0, 12);
}

/** Bump with any change to how the card looks (a new design, a new key). */
export const CARD_VERSION = 1;

export const cardPath = (issueDate: string, key: string) =>
  `news/text-cards/${issueDate}-${key}.jpg`;

/** A stored card, or null. */
export async function storedCard(issueDate: string, key: string) {
  if (!canStore()) return null;
  const blob = await get(cardPath(issueDate, key), {
    access: "private",
    useCache: false,
  });
  if (!blob?.stream) return null;
  return Buffer.from(await new Response(blob.stream).arrayBuffer());
}

/** The card's photo box (its hero, drawn at about this size). */
const CARD_PHOTO = { width: 1000, height: 420 };

/**
 * The Friday text's picture (its MMS): the Weekend Pick card drawn from
 * the week's frozen text record (its plan, days and place) plus the
 * issue's park photo, stored in Blob under its content key. A photo that
 * won't load after a retry gives the crayon playground instead, so a
 * photo hiccup never costs families the picture. Throws when the card
 * can't be drawn or stored (the caller alerts and sends plain SMS).
 */
export async function storeCard(
  issueDate: string,
  card: CardInput,
): Promise<{ key: string; bytes: number; photoMissed: boolean }> {
  const sent = await sentIssue(issueDate);
  if (!sent) throw new Error("no sent issue");
  const p = sent.issue.wheel_pick.photo;
  const wanted = card.kind === "park" ? p?.src : undefined;
  const uri =
    (await photoUri(wanted, fetch, CARD_PHOTO)) ??
    (wanted ? await photoUri(wanted, fetch, CARD_PHOTO) : null);
  const photo = uri && p ? { uri, credit: photoCreditLine(p) } : null;
  const key = cardKey(issueDate, card, photo ? wanted : undefined);
  const kept = await storedCard(issueDate, key).catch(() => null);
  if (kept) return { key, bytes: kept.byteLength, photoMissed: false };
  // Without its font the card would draw (and be kept) in a fallback face.
  if (process.env.VERCEL === "1" && !(await handFont()).length)
    throw new Error("the card font is missing from the bundle");
  const png = await renderTextCard({
    ...card,
    weekend: weekendLabel(issueDate),
    days: card.days.map((d) => ({
      ...d,
      label: new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        weekday: "long",
      }),
    })),
    photo,
  });
  const jpeg = await toJpeg(png);
  if (jpeg.byteLength > PREVIEW_MAX_BYTES)
    throw new Error(`${Math.round(jpeg.byteLength / 1024)} KB, over 600`);
  if (canStore()) {
    try {
      await put(cardPath(issueDate, key), jpeg, {
        access: "private",
        contentType: "image/jpeg",
        addRandomSuffix: false,
        allowOverwrite: false,
      });
    } catch (e) {
      // The same card stored by a run a moment ago: same bytes.
      if (!/already exists/i.test((e as Error)?.message ?? "")) throw e;
    }
  } else if (process.env.VERCEL === "1") throw new Error("no Blob token");
  return { key, bytes: jpeg.byteLength, photoMissed: !!wanted && !photo };
}

/** "Sat, Nov 28 and Sun, Nov 29" */
export function weekendLabel(issueDate: string): string {
  const day = (n: number) => {
    const t = new Date(`${issueDate}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + n);
    return t.toLocaleDateString("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };
  return `${day(2)} and ${day(3)}`;
}
