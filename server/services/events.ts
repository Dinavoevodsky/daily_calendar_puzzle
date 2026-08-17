import type { Event } from "@shared/schema";
import { storage } from "../db";

export type EntityType = "order" | "fulfillment" | "product" | "supplier" | "offer";

/** Append to the audit trail. Timelines in the admin UI read straight from it. */
export function logEvent(
  entityType: EntityType,
  entityId: string,
  type: string,
  message: string,
  data?: Record<string, unknown>,
): Promise<Event> {
  return storage.recordEvent({ entityType, entityId, type, message, data: data ?? null });
}
