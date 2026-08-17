import type { AdminMetrics, SupplierView } from "@shared/api";
import { computeMargin, DEFAULT_CURRENCY } from "@shared/pricing";
import type { FulfillmentStatus, OrderStatus } from "@shared/schema";
import { storage } from "../db";
import { openFulfillmentStatuses } from "../domain/order-status";
import { availableStock } from "../domain/routing";
import { loadOfferIndex } from "./catalog";

const REVENUE_WINDOW_DAYS = 14;

function dayKey(date: Date): string {
  return new Date(date).toISOString().slice(0, 10);
}

function lastNDays(days: number): string[] {
  const today = new Date();
  return Array.from({ length: days }, (_, offset) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - (days - 1 - offset));
    return dayKey(date);
  });
}

function countBy<T extends string>(values: T[]): Map<T, number> {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** Everything the admin dashboard needs, computed in one pass over the data. */
export async function buildMetrics(): Promise<AdminMetrics> {
  const [orders, fulfillments, products, suppliers] = await Promise.all([
    storage.listOrders(),
    storage.listFulfillments(),
    storage.listProducts(),
    storage.listSuppliers(),
  ]);

  // Cancelled orders are excluded from revenue but kept in the status breakdown.
  const billable = orders.filter((order) => order.status !== "cancelled");
  const revenueCents = billable.reduce((total, order) => total + order.totalCents, 0);
  const supplierCostCents = billable.reduce((total, order) => total + order.supplierCostCents, 0);
  const { profitCents, marginBps } = computeMargin(revenueCents, supplierCostCents);

  const orderStatusCounts = countBy(orders.map((order) => order.status));
  const fulfillmentStatusCounts = countBy(fulfillments.map((f) => f.status));

  const window = new Set(lastNDays(REVENUE_WINDOW_DAYS));
  const byDay = new Map<string, { revenueCents: number; costCents: number; orders: number }>();
  for (const day of window) byDay.set(day, { revenueCents: 0, costCents: 0, orders: 0 });
  for (const order of billable) {
    const key = dayKey(order.placedAt);
    const bucket = byDay.get(key);
    if (!bucket) continue;
    bucket.revenueCents += order.totalCents;
    bucket.costCents += order.supplierCostCents;
    bucket.orders += 1;
  }

  const unitsByProduct = new Map<string, { units: number; revenueCents: number }>();
  for (const order of billable) {
    for (const item of await storage.listOrderItems(order.id)) {
      const entry = unitsByProduct.get(item.productId) ?? { units: 0, revenueCents: 0 };
      entry.units += item.quantity;
      entry.revenueCents += item.totalCents;
      unitsByProduct.set(item.productId, entry);
    }
  }

  const productById = new Map(products.map((product) => [product.id, product]));
  const topProducts = [...unitsByProduct.entries()]
    .map(([productId, entry]) => ({
      productId,
      title: productById.get(productId)?.title ?? "Unknown product",
      units: entry.units,
      revenueCents: entry.revenueCents,
    }))
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 5);

  const supplierPerformance = suppliers.map((supplier) => {
    const own = fulfillments.filter((f) => f.supplierId === supplier.id);
    return {
      supplierId: supplier.id,
      name: supplier.name,
      fulfillments: own.length,
      delivered: own.filter((f) => f.status === "delivered").length,
      failed: own.filter((f) => f.status === "failed").length,
      costCents: own
        .filter((f) => f.status !== "cancelled" && f.status !== "failed")
        .reduce((total, f) => total + f.itemCostCents + f.shippingCostCents + f.handlingFeeCents, 0),
    };
  });

  const offerIndex = await loadOfferIndex();
  const outOfStockProducts = products
    .filter(
      (product) =>
        product.status === "active" && availableStock(offerIndex.get(product.id) ?? []) === 0,
    )
    .map((product) => ({ id: product.id, title: product.title, sku: product.sku }));

  return {
    currency: DEFAULT_CURRENCY,
    orderCount: billable.length,
    revenueCents,
    supplierCostCents,
    profitCents,
    marginBps,
    averageOrderValueCents:
      billable.length > 0 ? Math.round(revenueCents / billable.length) : 0,
    ordersByStatus: [...orderStatusCounts.entries()].map(([status, count]) => ({
      status: status as OrderStatus,
      count,
    })),
    fulfillmentsByStatus: [...fulfillmentStatusCounts.entries()].map(([status, count]) => ({
      status: status as FulfillmentStatus,
      count,
    })),
    needsAttentionCount: orders.filter((order) => order.status === "needs_attention").length,
    outOfStockProducts,
    revenueByDay: [...byDay.entries()].map(([date, bucket]) => ({ date, ...bucket })),
    topProducts,
    supplierPerformance,
  };
}

/** Supplier list enriched with the numbers an operator actually looks at. */
export async function listSupplierViews(): Promise<SupplierView[]> {
  const [suppliers, offers, fulfillments] = await Promise.all([
    storage.listSuppliers(),
    storage.listOffers(),
    storage.listFulfillments({ statuses: openFulfillmentStatuses }),
  ]);

  return suppliers.map((supplier) => {
    const own = offers.filter((offer) => offer.supplierId === supplier.id);
    return {
      id: supplier.id,
      code: supplier.code,
      name: supplier.name,
      status: supplier.status,
      adapter: supplier.adapter,
      handlingFeeCents: supplier.handlingFeeCents,
      defaultLeadTimeDays: supplier.defaultLeadTimeDays,
      shipsToCountries: supplier.shipsToCountries,
      reliability: supplier.reliability,
      contactEmail: supplier.contactEmail,
      createdAt: new Date(supplier.createdAt).toISOString(),
      offerCount: own.length,
      totalStock: own.reduce((total, offer) => total + offer.stockQty, 0),
      openFulfillments: fulfillments.filter((f) => f.supplierId === supplier.id).length,
    };
  });
}
