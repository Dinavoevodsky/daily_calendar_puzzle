import type {
  AdminFulfillmentView,
  AdminOrderView,
  CustomerOrderView,
  EventView,
  OrderItemView,
  ShipmentView,
} from "@shared/api";
import { computeMargin } from "@shared/pricing";
import type {
  Event,
  Fulfillment,
  FulfillmentItem,
  Order,
  OrderItem,
  Supplier,
} from "@shared/schema";
import { storage } from "../db";

function iso(value: Date | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function toOrderItemView(item: OrderItem): OrderItemView {
  return {
    id: item.id,
    productId: item.productId,
    sku: item.sku,
    title: item.title,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    totalCents: item.totalCents,
  };
}

export function toEventView(event: Event): EventView {
  return {
    id: event.id,
    entityType: event.entityType,
    entityId: event.entityId,
    type: event.type,
    message: event.message,
    data: event.data ?? null,
    createdAt: new Date(event.createdAt).toISOString(),
  };
}

type FulfillmentBundle = {
  fulfillment: Fulfillment;
  supplier: Supplier | undefined;
  items: FulfillmentItem[];
  orderItems: Map<string, OrderItem>;
};

function toShipmentView({ fulfillment, supplier, items, orderItems }: FulfillmentBundle): ShipmentView {
  return {
    id: fulfillment.id,
    status: fulfillment.status,
    supplierName: supplier?.name ?? "Unknown supplier",
    etaDays: fulfillment.etaDays,
    carrier: fulfillment.carrier,
    trackingNumber: fulfillment.trackingNumber,
    trackingUrl: fulfillment.trackingUrl,
    shippedAt: iso(fulfillment.shippedAt),
    deliveredAt: iso(fulfillment.deliveredAt),
    items: items.map((item) => ({
      title: orderItems.get(item.orderItemId)?.title ?? "Item",
      quantity: item.quantity,
    })),
  };
}

function toAdminFulfillmentView(bundle: FulfillmentBundle): AdminFulfillmentView {
  const { fulfillment, supplier, items, orderItems } = bundle;
  return {
    ...toShipmentView(bundle),
    orderId: fulfillment.orderId,
    supplierId: fulfillment.supplierId,
    supplierCode: supplier?.code ?? "unknown",
    adapter: supplier?.adapter ?? "manual",
    supplierOrderRef: fulfillment.supplierOrderRef,
    itemCostCents: fulfillment.itemCostCents,
    shippingCostCents: fulfillment.shippingCostCents,
    handlingFeeCents: fulfillment.handlingFeeCents,
    totalCostCents:
      fulfillment.itemCostCents + fulfillment.shippingCostCents + fulfillment.handlingFeeCents,
    attemptCount: fulfillment.attemptCount,
    lastError: fulfillment.lastError,
    nextAttemptAt: iso(fulfillment.nextAttemptAt),
    createdAt: new Date(fulfillment.createdAt).toISOString(),
    items: items.map((item) => ({
      title: orderItems.get(item.orderItemId)?.title ?? "Item",
      quantity: item.quantity,
      supplierSku: item.supplierSku,
      unitCostCents: item.unitCostCents,
      orderItemId: item.orderItemId,
    })),
  };
}

/** Total we owe suppliers for the shipments that are still live. */
export function supplierCostOf(fulfillments: Fulfillment[]): number {
  return fulfillments
    .filter((fulfillment) => fulfillment.status !== "cancelled" && fulfillment.status !== "failed")
    .reduce(
      (total, fulfillment) =>
        total +
        fulfillment.itemCostCents +
        fulfillment.shippingCostCents +
        fulfillment.handlingFeeCents,
      0,
    );
}

async function loadBundles(order: Order, items: OrderItem[]): Promise<FulfillmentBundle[]> {
  const [fulfillments, suppliers] = await Promise.all([
    storage.listFulfillments({ orderId: order.id }),
    storage.listSuppliers(),
  ]);
  const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const orderItemById = new Map(items.map((item) => [item.id, item]));

  return Promise.all(
    fulfillments.map(async (fulfillment) => ({
      fulfillment,
      supplier: supplierById.get(fulfillment.supplierId),
      items: await storage.listFulfillmentItems(fulfillment.id),
      orderItems: orderItemById,
    })),
  );
}

function addressOf(order: Order): CustomerOrderView["shippingAddress"] {
  return {
    name: order.shippingName,
    line1: order.shippingLine1,
    line2: order.shippingLine2,
    city: order.shippingCity,
    region: order.shippingRegion,
    postalCode: order.shippingPostalCode,
    country: order.shippingCountry,
  };
}

export async function buildCustomerOrderView(order: Order): Promise<CustomerOrderView> {
  const items = await storage.listOrderItems(order.id);
  const bundles = await loadBundles(order, items);
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    email: order.email,
    currency: order.currency,
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    placedAt: new Date(order.placedAt).toISOString(),
    shippingAddress: addressOf(order),
    items: items.map(toOrderItemView),
    // Cancelled shipments are noise for the customer.
    shipments: bundles
      .filter((bundle) => bundle.fulfillment.status !== "cancelled")
      .map(toShipmentView),
  };
}

export async function buildAdminOrderView(order: Order): Promise<AdminOrderView> {
  const items = await storage.listOrderItems(order.id);
  const bundles = await loadBundles(order, items);
  const supplierCostCents = supplierCostOf(bundles.map((bundle) => bundle.fulfillment));
  const { profitCents, marginBps } = computeMargin(order.totalCents, supplierCostCents);

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    email: order.email,
    currency: order.currency,
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    placedAt: new Date(order.placedAt).toISOString(),
    shippingAddress: addressOf(order),
    items: items.map(toOrderItemView),
    shipments: bundles
      .filter((bundle) => bundle.fulfillment.status !== "cancelled")
      .map(toShipmentView),
    id: order.id,
    notes: order.notes,
    updatedAt: new Date(order.updatedAt).toISOString(),
    supplierCostCents,
    profitCents,
    marginBps,
    fulfillments: bundles.map(toAdminFulfillmentView),
  };
}
