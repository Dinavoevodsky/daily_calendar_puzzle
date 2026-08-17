import { randomBytes } from "crypto";
import type {
  AdminOrderDetail,
  AdminOrderSummary,
  CheckoutResponse,
  CustomerOrderView,
  RoutingPreview,
} from "@shared/api";
import { DEFAULT_CURRENCY, shippingForSubtotal } from "@shared/pricing";
import type { CheckoutRequest, NewOrderItem, Order } from "@shared/schema";
import { storage } from "../db";
import { isAvailable, routeLineItem, type RoutingStrategy } from "../domain/routing";
import { loadOfferIndex } from "./catalog";
import { logEvent } from "./events";
import { routeOrder } from "./fulfillment";
import { buildAdminOrderView, buildCustomerOrderView, toEventView } from "./views";

/** Checkout rejections that should reach the customer as 4xx, not a 500. */
export class CheckoutError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

function orderNumberCandidate(): string {
  const today = new Date();
  const datePart = [
    today.getUTCFullYear().toString().slice(2),
    String(today.getUTCMonth() + 1).padStart(2, "0"),
    String(today.getUTCDate()).padStart(2, "0"),
  ].join("");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `DS-${datePart}-${suffix}`;
}

async function allocateOrderNumber(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = orderNumberCandidate();
    if (!(await storage.getOrderByNumber(candidate))) return candidate;
  }
  throw new Error("Could not allocate a unique order number");
}

/**
 * Place an order.
 *
 * Prices come from the catalog, never from the request — the client only says
 * what and how many. Availability is checked up front so customers are told at
 * checkout rather than by an apology email later.
 */
export async function createOrder(input: CheckoutRequest): Promise<CheckoutResponse> {
  const offerIndex = await loadOfferIndex();

  const lines = await Promise.all(
    input.items.map(async (line) => {
      const product = await storage.getProduct(line.productId);
      if (!product || product.status !== "active") {
        throw new CheckoutError(`Product ${line.productId} is not available`, 404);
      }
      return { product, quantity: line.quantity };
    }),
  );

  // Merge duplicate lines so quantity checks see the true demand per product.
  const merged = new Map<string, { product: (typeof lines)[number]["product"]; quantity: number }>();
  for (const line of lines) {
    const existing = merged.get(line.product.id);
    merged.set(line.product.id, {
      product: line.product,
      quantity: (existing?.quantity ?? 0) + line.quantity,
    });
  }

  const unavailable = [...merged.values()].filter(
    (line) =>
      !isAvailable(
        offerIndex.get(line.product.id) ?? [],
        line.quantity,
        input.shippingAddress.country,
      ),
  );
  if (unavailable.length > 0) {
    throw new CheckoutError(
      "Some items cannot be shipped to that address right now",
      409,
      unavailable.map((line) => ({
        productId: line.product.id,
        title: line.product.title,
        quantity: line.quantity,
      })),
    );
  }

  const subtotalCents = [...merged.values()].reduce(
    (total, line) => total + line.product.priceCents * line.quantity,
    0,
  );
  const shippingCents = shippingForSubtotal(subtotalCents);
  // A tax engine (per-destination rates, nexus rules) plugs in here.
  const taxCents = 0;

  const order = await storage.createOrder({
    orderNumber: await allocateOrderNumber(),
    email: input.email,
    status: "pending",
    currency: DEFAULT_CURRENCY,
    subtotalCents,
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
    shippingName: input.shippingAddress.name,
    shippingLine1: input.shippingAddress.line1,
    shippingLine2: input.shippingAddress.line2 ?? null,
    shippingCity: input.shippingAddress.city,
    shippingRegion: input.shippingAddress.region ?? null,
    shippingPostalCode: input.shippingAddress.postalCode,
    shippingCountry: input.shippingAddress.country,
    notes: input.notes ?? null,
  });

  const items: NewOrderItem[] = [...merged.values()].map((line) => ({
    orderId: order.id,
    productId: line.product.id,
    sku: line.product.sku,
    title: line.product.title,
    quantity: line.quantity,
    unitPriceCents: line.product.priceCents,
    totalCents: line.product.priceCents * line.quantity,
  }));
  await storage.createOrderItems(items);

  await logEvent("order", order.id, "order.placed", `Order ${order.orderNumber} placed`, {
    email: order.email,
    totalCents: order.totalCents,
    lines: items.length,
  });

  const { unroutable } = await routeOrder(order.id);
  const placed = (await storage.getOrder(order.id)) ?? order;

  return {
    order: await buildCustomerOrderView(placed),
    unroutable: unroutable.map((line) => ({
      productId: line.productId,
      title: line.title,
      reason: line.reason,
    })),
  };
}

/**
 * Customer-facing lookup. The email must match the order, so an order number
 * alone does not expose someone's address.
 */
export async function findCustomerOrder(
  orderNumber: string,
  email: string,
): Promise<CustomerOrderView | undefined> {
  const order = await storage.getOrderByNumber(orderNumber.trim().toUpperCase());
  if (!order) return undefined;
  if (order.email.toLowerCase() !== email.trim().toLowerCase()) return undefined;
  return buildCustomerOrderView(order);
}

async function toSummary(order: Order): Promise<AdminOrderSummary> {
  const [items, fulfillments] = await Promise.all([
    storage.listOrderItems(order.id),
    storage.listFulfillments({ orderId: order.id }),
  ]);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    email: order.email,
    status: order.status,
    totalCents: order.totalCents,
    supplierCostCents: order.supplierCostCents,
    profitCents: order.totalCents - order.supplierCostCents,
    currency: order.currency,
    placedAt: new Date(order.placedAt).toISOString(),
    itemCount: items.reduce((total, item) => total + item.quantity, 0),
    shipmentCount: fulfillments.filter((f) => f.status !== "cancelled").length,
    destinationCountry: order.shippingCountry,
  };
}

export async function listAdminOrders(limit = 100): Promise<AdminOrderSummary[]> {
  const orders = await storage.listOrders({ limit });
  return Promise.all(orders.map(toSummary));
}

export async function getAdminOrderDetail(orderId: string): Promise<AdminOrderDetail | undefined> {
  const order = await storage.getOrder(orderId);
  if (!order) return undefined;

  const orderEvents = await storage.listEvents({ entityType: "order", entityId: order.id });
  const fulfillments = await storage.listFulfillments({ orderId: order.id });
  const fulfillmentEvents = (
    await Promise.all(
      fulfillments.map((fulfillment) =>
        storage.listEvents({ entityType: "fulfillment", entityId: fulfillment.id }),
      ),
    )
  ).flat();

  const events = [...orderEvents, ...fulfillmentEvents]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map(toEventView);

  return { order: await buildAdminOrderView(order), events };
}

/**
 * Dry-run the router for an arbitrary basket. Lets an operator see why a
 * product would go to one supplier over another before anything is bought.
 */
export async function previewRouting(input: {
  items: { productId: string; quantity: number }[];
  destinationCountry: string;
  strategy?: RoutingStrategy;
}): Promise<RoutingPreview> {
  const strategy = input.strategy ?? "balanced";
  const offerIndex = await loadOfferIndex();

  const lines = await Promise.all(
    input.items.map(async (line) => {
      const product = await storage.getProduct(line.productId);
      const decision = routeLineItem({
        productId: line.productId,
        quantity: line.quantity,
        destinationCountry: input.destinationCountry,
        offers: offerIndex.get(line.productId) ?? [],
        strategy,
      });
      return {
        productId: line.productId,
        title: product?.title ?? "Unknown product",
        quantity: line.quantity,
        chosenSupplier: decision.chosen?.supplierName ?? null,
        unroutableReason: decision.unroutableReason ?? null,
        candidates: decision.candidates
          .map((candidate) => ({
            supplierName: candidate.supplierName,
            eligible: candidate.eligible,
            rejectedReason: candidate.rejectedReason ?? null,
            landedCostCents: candidate.landedCostCents,
            leadTimeDays: candidate.leadTimeDays,
            chosen: candidate.offerId === decision.chosen?.offerId,
          }))
          .sort((a, b) => Number(b.chosen) - Number(a.chosen) || a.landedCostCents - b.landedCostCents),
      };
    }),
  );

  return { destinationCountry: input.destinationCountry, strategy, lines };
}
