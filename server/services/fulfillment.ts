import type { WorkerTickResult } from "@shared/api";
import type { Fulfillment, NewFulfillmentItem, Order, OrderItem } from "@shared/schema";
import { config } from "../config";
import { storage } from "../db";
import {
  openFulfillmentStatuses,
  orderStatusLabels,
  rollUpOrderStatus,
} from "../domain/order-status";
import { routeLineItem, type RoutingStrategy } from "../domain/routing";
import { getAdapter } from "../suppliers/registry";
import type { SupplierOrderLine } from "../suppliers/types";
import { loadOfferIndex } from "./catalog";
import { logEvent } from "./events";
import { supplierCostOf } from "./views";

/**
 * Order fulfillment: turn paid orders into purchase orders at suppliers, then
 * chase those purchase orders until parcels are delivered.
 *
 * Stock is reserved at routing time (offer stock is decremented) and released
 * whenever a shipment is cancelled or permanently fails, so the catalog never
 * promises units that are already spoken for.
 */

/** Guards against an unbounded loop when offers keep losing their stock race. */
const MAX_RESERVATION_ATTEMPTS = 5;

export type UnroutableLine = { productId: string; title: string; reason: string };

export type RouteOrderResult = {
  fulfillments: Fulfillment[];
  unroutable: UnroutableLine[];
};

type PlannedLine = {
  orderItem: OrderItem;
  offerId: string;
  supplierId: string;
  supplierSku: string;
  quantity: number;
  unitCostCents: number;
  shippingCostCents: number;
  leadTimeDays: number;
};

/** Quantity per order item already covered by a live shipment. */
async function coverageByOrderItem(orderId: string): Promise<Map<string, number>> {
  const fulfillments = await storage.listFulfillments({ orderId });
  const live = fulfillments.filter(
    (fulfillment) => fulfillment.status !== "cancelled" && fulfillment.status !== "failed",
  );
  const covered = new Map<string, number>();
  for (const fulfillment of live) {
    const items = await storage.listFulfillmentItems(fulfillment.id);
    for (const item of items) {
      covered.set(item.orderItemId, (covered.get(item.orderItemId) ?? 0) + item.quantity);
    }
  }
  return covered;
}

/**
 * Route every uncovered unit on the order to a supplier and open the resulting
 * purchase orders. Safe to call again: already-covered quantities are skipped,
 * which is what makes "reroute after a failure" work.
 */
export async function routeOrder(
  orderId: string,
  strategy: RoutingStrategy = "balanced",
): Promise<RouteOrderResult> {
  const order = await storage.getOrder(orderId);
  if (!order) throw new Error(`Order ${orderId} not found`);
  if (order.status === "cancelled") return { fulfillments: [], unroutable: [] };

  const items = await storage.listOrderItems(order.id);
  const covered = await coverageByOrderItem(order.id);
  const offerIndex = await loadOfferIndex();

  const planned: PlannedLine[] = [];
  const unroutable: UnroutableLine[] = [];

  for (const item of items) {
    const remaining = item.quantity - (covered.get(item.id) ?? 0);
    if (remaining <= 0) continue;

    const excludedOfferIds = new Set<string>();
    let reserved = false;

    for (let attempt = 0; attempt < MAX_RESERVATION_ATTEMPTS && !reserved; attempt += 1) {
      const offers = (offerIndex.get(item.productId) ?? []).filter(
        (entry) => !excludedOfferIds.has(entry.offer.id),
      );
      const decision = routeLineItem({
        productId: item.productId,
        quantity: remaining,
        destinationCountry: order.shippingCountry,
        offers,
        strategy,
      });

      if (!decision.chosen) {
        const reason = decision.unroutableReason ?? "No eligible supplier";
        unroutable.push({ productId: item.productId, title: item.title, reason });
        await logEvent("order", order.id, "routing.failed", `Could not route ${item.title}`, {
          productId: item.productId,
          quantity: remaining,
          reason,
          candidates: decision.candidates,
        });
        break;
      }

      const chosen = decision.chosen;
      const claimed = await storage.adjustOfferStock(chosen.offerId, -remaining);
      if (!claimed) {
        // Someone else took the stock between read and reserve; try the next best.
        excludedOfferIds.add(chosen.offerId);
        continue;
      }

      const entry = offers.find((candidate) => candidate.offer.id === chosen.offerId)!;
      planned.push({
        orderItem: item,
        offerId: chosen.offerId,
        supplierId: chosen.supplierId,
        supplierSku: entry.offer.supplierSku,
        quantity: remaining,
        unitCostCents: chosen.unitCostCents,
        shippingCostCents: chosen.shippingCostCents,
        leadTimeDays: chosen.leadTimeDays,
      });
      reserved = true;

      await logEvent("order", order.id, "routing.assigned", `${item.title} → ${chosen.supplierName}`, {
        productId: item.productId,
        quantity: remaining,
        supplierId: chosen.supplierId,
        landedCostCents: chosen.landedCostCents,
        leadTimeDays: chosen.leadTimeDays,
        alternatives: decision.candidates.length - 1,
      });
    }
  }

  const created = await openFulfillments(order, planned);
  await refreshOrderStatus(order.id);
  return { fulfillments: created, unroutable };
}

/** One purchase order per supplier, so a split order becomes two parcels. */
async function openFulfillments(order: Order, planned: PlannedLine[]): Promise<Fulfillment[]> {
  const bySupplier = new Map<string, PlannedLine[]>();
  for (const line of planned) {
    bySupplier.set(line.supplierId, [...(bySupplier.get(line.supplierId) ?? []), line]);
  }

  const created: Fulfillment[] = [];
  for (const [supplierId, lines] of bySupplier) {
    const supplier = await storage.getSupplier(supplierId);
    if (!supplier) continue;

    const itemCostCents = lines.reduce(
      (total, line) => total + line.unitCostCents * line.quantity,
      0,
    );
    // Suppliers charge one shipping fee per parcel, not per line.
    const shippingCostCents = Math.max(...lines.map((line) => line.shippingCostCents));
    const etaDays = Math.max(...lines.map((line) => line.leadTimeDays));

    const fulfillment = await storage.createFulfillment({
      orderId: order.id,
      supplierId,
      status: "pending",
      itemCostCents,
      shippingCostCents,
      handlingFeeCents: supplier.handlingFeeCents,
      etaDays,
    });

    const fulfillmentItems: NewFulfillmentItem[] = lines.map((line) => ({
      fulfillmentId: fulfillment.id,
      orderItemId: line.orderItem.id,
      productId: line.orderItem.productId,
      offerId: line.offerId,
      supplierSku: line.supplierSku,
      quantity: line.quantity,
      unitCostCents: line.unitCostCents,
    }));
    await storage.createFulfillmentItems(fulfillmentItems);

    await logEvent(
      "fulfillment",
      fulfillment.id,
      "fulfillment.created",
      `Purchase order opened with ${supplier.name}`,
      { orderId: order.id, orderNumber: order.orderNumber, lines: lines.length, itemCostCents },
    );
    created.push(fulfillment);
  }
  return created;
}

/** Put reserved units back on the shelf when a shipment will never happen. */
async function releaseStock(fulfillmentId: string): Promise<void> {
  const items = await storage.listFulfillmentItems(fulfillmentId);
  for (const item of items) {
    if (!item.offerId) continue;
    await storage.adjustOfferStock(item.offerId, item.quantity);
  }
}

/** Recompute the order's status and supplier cost from its shipments. */
export async function refreshOrderStatus(orderId: string): Promise<Order | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order) return undefined;

  const fulfillments = await storage.listFulfillments({ orderId });
  const items = await storage.listOrderItems(orderId);
  const covered = await coverageByOrderItem(orderId);
  const fullyCovered = items.every((item) => (covered.get(item.id) ?? 0) >= item.quantity);

  const statuses = fulfillments.map((fulfillment) => fulfillment.status);
  let status = rollUpOrderStatus(statuses, order.status);
  // Unrouted lines are a human problem even when every open shipment is fine.
  if (!fullyCovered && status !== "cancelled") {
    status = "needs_attention";
  }

  const supplierCostCents = supplierCostOf(fulfillments);
  if (status === order.status && supplierCostCents === order.supplierCostCents) return order;

  const updated = await storage.updateOrder(orderId, { status, supplierCostCents });
  if (status !== order.status) {
    await logEvent("order", orderId, "order.status", `Order is now ${orderStatusLabels[status]}`, {
      from: order.status,
      to: status,
    });
  }
  return updated;
}

async function buildSupplierLines(fulfillmentId: string): Promise<SupplierOrderLine[]> {
  const items = await storage.listFulfillmentItems(fulfillmentId);
  return Promise.all(
    items.map(async (item) => {
      const product = await storage.getProduct(item.productId);
      return {
        supplierSku: item.supplierSku,
        title: product?.title ?? "Item",
        quantity: item.quantity,
        unitCostCents: item.unitCostCents,
      };
    }),
  );
}

function backoffMs(attempt: number): number {
  return config.worker.retryBackoffMs * 2 ** Math.max(0, attempt - 1);
}

/**
 * Send every pending purchase order to its supplier. Retryable failures are
 * scheduled with exponential backoff; permanent ones fail the shipment, release
 * the stock and flag the order for a human.
 */
export async function submitPendingFulfillments(now = new Date()): Promise<WorkerTickResult> {
  const pending = await storage.listFulfillments({ statuses: ["pending"] });
  const result: WorkerTickResult = { submitted: 0, failed: 0, manual: 0, statusUpdates: 0 };
  const touchedOrders = new Set<string>();

  for (const fulfillment of pending) {
    if (fulfillment.nextAttemptAt && fulfillment.nextAttemptAt.getTime() > now.getTime()) continue;

    const [order, supplier] = await Promise.all([
      storage.getOrder(fulfillment.orderId),
      storage.getSupplier(fulfillment.supplierId),
    ]);
    if (!order || !supplier) continue;

    const attempt = fulfillment.attemptCount + 1;
    const adapter = getAdapter(supplier.adapter);
    const lines = await buildSupplierLines(fulfillment.id);

    let outcome: Awaited<ReturnType<typeof adapter.submitOrder>>;
    try {
      outcome = await adapter.submitOrder({
        fulfillmentId: fulfillment.id,
        orderNumber: order.orderNumber,
        supplier,
        lines,
        email: order.email,
        shipTo: {
          name: order.shippingName,
          line1: order.shippingLine1,
          line2: order.shippingLine2 ?? undefined,
          city: order.shippingCity,
          region: order.shippingRegion ?? undefined,
          postalCode: order.shippingPostalCode,
          country: order.shippingCountry,
        },
        attempt,
      });
    } catch (error) {
      // An adapter that throws is treated as a retryable transport failure.
      outcome = {
        outcome: "rejected",
        retryable: true,
        message: error instanceof Error ? error.message : "Supplier adapter threw",
      };
    }

    touchedOrders.add(fulfillment.orderId);

    if (outcome.outcome === "accepted") {
      await storage.updateFulfillment(fulfillment.id, {
        status: "submitted",
        supplierOrderRef: outcome.supplierOrderRef,
        etaDays: outcome.etaDays,
        attemptCount: attempt,
        lastError: null,
        nextAttemptAt: null,
        submittedAt: now,
      });
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.submitted",
        `${supplier.name} accepted PO ${outcome.supplierOrderRef}`,
        { etaDays: outcome.etaDays, attempt },
      );
      result.submitted += 1;
      continue;
    }

    if (outcome.outcome === "manual") {
      await storage.updateFulfillment(fulfillment.id, {
        status: "awaiting_manual",
        attemptCount: attempt,
        lastError: null,
        nextAttemptAt: null,
      });
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.manual",
        `${supplier.name} needs a manual order: ${outcome.message}`,
      );
      result.manual += 1;
      continue;
    }

    const canRetry = outcome.retryable && attempt < config.worker.maxSubmitAttempts;
    if (canRetry) {
      await storage.updateFulfillment(fulfillment.id, {
        attemptCount: attempt,
        lastError: outcome.message,
        nextAttemptAt: new Date(now.getTime() + backoffMs(attempt)),
      });
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.retry",
        `Attempt ${attempt} failed: ${outcome.message}`,
        { retryInMs: backoffMs(attempt) },
      );
      continue;
    }

    await releaseStock(fulfillment.id);
    await storage.updateFulfillment(fulfillment.id, {
      status: "failed",
      attemptCount: attempt,
      lastError: outcome.message,
      nextAttemptAt: null,
    });
    await logEvent(
      "fulfillment",
      fulfillment.id,
      "fulfillment.failed",
      `${supplier.name} could not fulfill: ${outcome.message}`,
      { attempts: attempt },
    );
    result.failed += 1;
  }

  for (const orderId of touchedOrders) await refreshOrderStatus(orderId);
  return result;
}

/** Poll suppliers for tracking and delivery on everything still in flight. */
export async function syncShipmentStatuses(): Promise<number> {
  const open = await storage.listFulfillments({ statuses: ["submitted", "accepted", "shipped"] });
  const touchedOrders = new Set<string>();
  let updates = 0;

  for (const fulfillment of open) {
    if (!fulfillment.supplierOrderRef || !fulfillment.submittedAt) continue;
    const supplier = await storage.getSupplier(fulfillment.supplierId);
    if (!supplier) continue;

    const adapter = getAdapter(supplier.adapter);
    let status: Awaited<ReturnType<typeof adapter.getShipmentStatus>>;
    try {
      status = await adapter.getShipmentStatus({
        supplier,
        supplierOrderRef: fulfillment.supplierOrderRef,
        submittedAt: fulfillment.submittedAt,
        etaDays: fulfillment.etaDays,
      });
    } catch (error) {
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.poll_failed",
        `Could not read status from ${supplier.name}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
      continue;
    }

    if (status.state === "processing") continue;

    if (status.state === "cancelled") {
      await releaseStock(fulfillment.id);
      await storage.updateFulfillment(fulfillment.id, {
        status: "cancelled",
        lastError: status.message,
      });
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.cancelled",
        `${supplier.name} cancelled the shipment: ${status.message}`,
      );
    } else if (status.state === "shipped" && fulfillment.status !== "shipped") {
      await storage.updateFulfillment(fulfillment.id, {
        status: "shipped",
        carrier: status.carrier,
        trackingNumber: status.trackingNumber,
        trackingUrl: status.trackingUrl,
        shippedAt: status.shippedAt,
      });
      await logEvent(
        "fulfillment",
        fulfillment.id,
        "fulfillment.shipped",
        `Shipped via ${status.carrier} (${status.trackingNumber})`,
      );
    } else if (status.state === "delivered") {
      await storage.updateFulfillment(fulfillment.id, {
        status: "delivered",
        carrier: status.carrier,
        trackingNumber: status.trackingNumber,
        trackingUrl: status.trackingUrl,
        shippedAt: fulfillment.shippedAt ?? status.shippedAt,
        deliveredAt: status.deliveredAt,
      });
      await logEvent("fulfillment", fulfillment.id, "fulfillment.delivered", "Parcel delivered");
    } else {
      continue;
    }

    updates += 1;
    touchedOrders.add(fulfillment.orderId);
  }

  for (const orderId of touchedOrders) await refreshOrderStatus(orderId);
  return updates;
}

/** One full worker pass: push new POs out, pull shipment status back in. */
export async function runFulfillmentTick(now = new Date()): Promise<WorkerTickResult> {
  const submitted = await submitPendingFulfillments(now);
  const statusUpdates = await syncShipmentStatuses();
  return { ...submitted, statusUpdates };
}

/** Put a failed shipment back in the queue (admin "retry" action). */
export async function retryFulfillment(fulfillmentId: string): Promise<Fulfillment | undefined> {
  const fulfillment = await storage.getFulfillment(fulfillmentId);
  if (!fulfillment) return undefined;
  if (fulfillment.status !== "failed" && fulfillment.status !== "awaiting_manual") {
    throw new Error(`Fulfillment is ${fulfillment.status}, only failed shipments can be retried`);
  }

  // A failed shipment released its stock, so claim it again before requeueing.
  if (fulfillment.status === "failed") {
    const items = await storage.listFulfillmentItems(fulfillmentId);
    for (const item of items) {
      if (!item.offerId) continue;
      const claimed = await storage.adjustOfferStock(item.offerId, -item.quantity);
      if (!claimed) {
        throw new Error("Supplier is out of stock; reroute the order instead");
      }
    }
  }

  const updated = await storage.updateFulfillment(fulfillmentId, {
    status: "pending",
    attemptCount: 0,
    lastError: null,
    nextAttemptAt: null,
  });
  await logEvent("fulfillment", fulfillmentId, "fulfillment.retry_queued", "Queued for resubmission");
  await refreshOrderStatus(fulfillment.orderId);
  return updated;
}

/** Cancel a shipment that has not left the supplier, releasing its stock. */
export async function cancelFulfillment(
  fulfillmentId: string,
  reason = "Cancelled by operator",
): Promise<Fulfillment | undefined> {
  const fulfillment = await storage.getFulfillment(fulfillmentId);
  if (!fulfillment) return undefined;
  if (fulfillment.status === "shipped" || fulfillment.status === "delivered") {
    throw new Error("Shipment is already on its way and cannot be cancelled");
  }
  if (fulfillment.status !== "failed" && fulfillment.status !== "cancelled") {
    await releaseStock(fulfillmentId);
  }

  const updated = await storage.updateFulfillment(fulfillmentId, {
    status: "cancelled",
    lastError: reason,
  });
  await logEvent("fulfillment", fulfillmentId, "fulfillment.cancelled", reason);
  await refreshOrderStatus(fulfillment.orderId);
  return updated;
}

/** Record tracking a human obtained from a manual supplier. */
export async function recordManualShipment(
  fulfillmentId: string,
  tracking: { carrier: string; trackingNumber: string; trackingUrl?: string },
): Promise<Fulfillment | undefined> {
  const fulfillment = await storage.getFulfillment(fulfillmentId);
  if (!fulfillment) return undefined;

  const updated = await storage.updateFulfillment(fulfillmentId, {
    status: "shipped",
    carrier: tracking.carrier,
    trackingNumber: tracking.trackingNumber,
    trackingUrl: tracking.trackingUrl ?? null,
    shippedAt: new Date(),
    lastError: null,
  });
  await logEvent(
    "fulfillment",
    fulfillmentId,
    "fulfillment.shipped",
    `Tracking recorded manually: ${tracking.carrier} ${tracking.trackingNumber}`,
  );
  await refreshOrderStatus(fulfillment.orderId);
  return updated;
}

/**
 * Re-plan an order: drop shipments that failed or never left, then route the
 * now-uncovered lines again — the usual response to a supplier going dark.
 */
export async function rerouteOrder(
  orderId: string,
  strategy: RoutingStrategy = "balanced",
): Promise<RouteOrderResult> {
  const fulfillments = await storage.listFulfillments({ orderId });
  for (const fulfillment of fulfillments) {
    if (fulfillment.status === "pending" || fulfillment.status === "awaiting_manual") {
      await cancelFulfillment(fulfillment.id, "Cancelled for rerouting");
    } else if (fulfillment.status === "failed") {
      // Stock was already released when it failed; just take it out of the way.
      await storage.updateFulfillment(fulfillment.id, { status: "cancelled" });
    }
  }
  await logEvent("order", orderId, "order.reroute", "Order rerouted to alternative suppliers");
  return routeOrder(orderId, strategy);
}

/** Cancel the whole order, releasing anything not already in transit. */
export async function cancelOrder(orderId: string, reason: string): Promise<Order | undefined> {
  const fulfillments = await storage.listFulfillments({ orderId });
  for (const fulfillment of fulfillments) {
    if (openFulfillmentStatuses.includes(fulfillment.status) && fulfillment.status !== "shipped") {
      await cancelFulfillment(fulfillment.id, reason);
    }
  }
  const order = await storage.updateOrder(orderId, { status: "cancelled" });
  await logEvent("order", orderId, "order.cancelled", reason);
  return order;
}
