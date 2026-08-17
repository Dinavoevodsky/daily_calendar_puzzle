import type {
  FulfillmentStatus,
  OrderStatus,
  ProductStatus,
  SupplierAdapterKey,
  SupplierStatus,
} from "./schema";

/**
 * Wire types shared by the server and the React app.
 *
 * Dates are ISO strings here rather than `Date`, because that is what actually
 * survives JSON. Anything cost-related lives only on the admin views — the
 * customer-facing shapes never carry supplier costs or margins.
 */

export type StorefrontProduct = {
  id: string;
  sku: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  imageUrl: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  currency: string;
  inStock: boolean;
  availableStock: number;
  /** Fastest lead time among sellable offers, null when unavailable. */
  leadTimeDays: number | null;
};

export type OrderItemView = {
  id: string;
  productId: string;
  sku: string;
  title: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
};

export type ShipmentView = {
  id: string;
  status: FulfillmentStatus;
  supplierName: string;
  etaDays: number;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: { title: string; quantity: number }[];
};

/** What the customer sees when tracking an order. */
export type CustomerOrderView = {
  orderNumber: string;
  status: OrderStatus;
  email: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  placedAt: string;
  shippingAddress: {
    name: string;
    line1: string;
    line2: string | null;
    city: string;
    region: string | null;
    postalCode: string;
    country: string;
  };
  items: OrderItemView[];
  shipments: ShipmentView[];
};

/** The admin view carries costs and richer line detail than the customer's. */
export type AdminFulfillmentView = Omit<ShipmentView, "items"> & {
  orderId: string;
  supplierId: string;
  supplierCode: string;
  adapter: SupplierAdapterKey;
  supplierOrderRef: string | null;
  itemCostCents: number;
  shippingCostCents: number;
  handlingFeeCents: number;
  totalCostCents: number;
  attemptCount: number;
  lastError: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  items: {
    title: string;
    quantity: number;
    supplierSku: string;
    unitCostCents: number;
    orderItemId: string;
  }[];
};

export type EventView = {
  id: string;
  entityType: string;
  entityId: string;
  type: string;
  message: string;
  data: Record<string, unknown> | null;
  createdAt: string;
};

export type AdminOrderView = CustomerOrderView & {
  id: string;
  notes: string | null;
  updatedAt: string;
  supplierCostCents: number;
  profitCents: number;
  marginBps: number;
  fulfillments: AdminFulfillmentView[];
};

export type AdminOrderDetail = {
  order: AdminOrderView;
  events: EventView[];
};

export type AdminOrderSummary = {
  id: string;
  orderNumber: string;
  email: string;
  status: OrderStatus;
  totalCents: number;
  supplierCostCents: number;
  profitCents: number;
  currency: string;
  placedAt: string;
  itemCount: number;
  shipmentCount: number;
  destinationCountry: string;
};

export type SupplierView = {
  id: string;
  code: string;
  name: string;
  status: SupplierStatus;
  adapter: SupplierAdapterKey;
  handlingFeeCents: number;
  defaultLeadTimeDays: number;
  shipsToCountries: string[];
  reliability: number;
  contactEmail: string | null;
  createdAt: string;
  offerCount: number;
  /** Units this supplier currently has across all its offers. */
  totalStock: number;
  openFulfillments: number;
};

export type AdminProductView = {
  id: string;
  sku: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  imageUrl: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  weightGrams: number;
  status: ProductStatus;
  createdAt: string;
  offers: AdminOfferView[];
  /** Cheapest landed unit cost across sellable offers. */
  bestUnitCostCents: number | null;
  marginBps: number | null;
  suggestedPriceCents: number | null;
  availableStock: number;
};

export type AdminOfferView = {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierStatus: SupplierStatus;
  productId: string;
  supplierSku: string;
  unitCostCents: number;
  shippingCostCents: number;
  stockQty: number;
  leadTimeDays: number;
  active: boolean;
  updatedAt: string;
};

export type AdminMetrics = {
  currency: string;
  orderCount: number;
  revenueCents: number;
  supplierCostCents: number;
  profitCents: number;
  marginBps: number;
  averageOrderValueCents: number;
  ordersByStatus: { status: OrderStatus; count: number }[];
  fulfillmentsByStatus: { status: FulfillmentStatus; count: number }[];
  needsAttentionCount: number;
  outOfStockProducts: { id: string; title: string; sku: string }[];
  revenueByDay: { date: string; revenueCents: number; costCents: number; orders: number }[];
  topProducts: { productId: string; title: string; units: number; revenueCents: number }[];
  supplierPerformance: {
    supplierId: string;
    name: string;
    fulfillments: number;
    delivered: number;
    failed: number;
    costCents: number;
  }[];
};

/** Explains, per line, which supplier would be picked and why. */
export type RoutingPreview = {
  destinationCountry: string;
  strategy: string;
  lines: {
    productId: string;
    title: string;
    quantity: number;
    chosenSupplier: string | null;
    unroutableReason: string | null;
    candidates: {
      supplierName: string;
      eligible: boolean;
      rejectedReason: string | null;
      landedCostCents: number;
      leadTimeDays: number;
      chosen: boolean;
    }[];
  }[];
};

export type CheckoutResponse = {
  order: CustomerOrderView;
  /** Lines that could not be routed to any supplier, if any. */
  unroutable: { productId: string; title: string; reason: string }[];
};

export type WorkerTickResult = {
  submitted: number;
  failed: number;
  manual: number;
  statusUpdates: number;
};
