import "server-only";
import { db } from "@/db";
import { kidEvents } from "@/db/schema";
import type { EventRow } from "@/lib/events/model";
import { toRow } from "@/lib/events/store";

/**
 * Every stored kids' event, straight from the database (no cache: the
 * reel drafter runs outside Next). Read-only. The weekend reel picks from
 * these (lib/reels/events.ts weekendPicks).
 */
export async function storedEvents(): Promise<EventRow[]> {
  const rows = await db.select().from(kidEvents);
  return rows.map(toRow);
}
