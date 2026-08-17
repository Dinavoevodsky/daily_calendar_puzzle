import type { FulfillmentStatus, OrderStatus } from "@shared/schema";

/**
 * An order's status is derived from its shipments rather than stored by hand,
 * so a split order (two suppliers, two parcels) always reports the truth.
 */
export function rollUpOrderStatus(
  fulfillmentStatuses: readonly FulfillmentStatus[],
  currentStatus: OrderStatus,
): OrderStatus {
  if (currentStatus === "cancelled") return "cancelled";

  const live = fulfillmentStatuses.filter((status) => status !== "cancelled");
  if (live.length === 0) {
    return fulfillmentStatuses.length > 0 ? "cancelled" : "pending";
  }

  if (live.some((status) => status === "failed" || status === "awaiting_manual")) {
    return "needs_attention";
  }
  if (live.every((status) => status === "delivered")) return "delivered";
  if (live.every((status) => status === "shipped" || status === "delivered")) return "shipped";
  if (live.some((status) => status === "shipped" || status === "delivered")) {
    return "partially_shipped";
  }
  return "routed";
}

/** Human phrasing for audit-trail messages, so timelines don't read as slugs. */
export const orderStatusLabels: Record<OrderStatus, string> = {
  pending: "pending",
  routed: "routed to suppliers",
  partially_shipped: "partially shipped",
  shipped: "shipped",
  delivered: "delivered",
  needs_attention: "in need of attention",
  cancelled: "cancelled",
};

/** Orders past this point can no longer be cancelled from the admin UI. */
export function isCancellable(status: OrderStatus): boolean {
  return status === "pending" || status === "routed" || status === "needs_attention";
}

/** Fulfillments the worker still has work to do on. */
export const openFulfillmentStatuses: readonly FulfillmentStatus[] = [
  "pending",
  "submitted",
  "accepted",
  "shipped",
];
