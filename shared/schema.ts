import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

/**
 * Drop shipping domain.
 *
 * Money is always stored as integer minor units (cents) to avoid float drift.
 * The retail side (products/orders) and the supply side (suppliers/offers) are
 * kept separate: a product is what we sell, an offer is one supplier's promise
 * to fulfill it at a cost.
 */

export const supplierStatuses = ["active", "paused"] as const;
export type SupplierStatus = (typeof supplierStatuses)[number];

/** Adapter key deciding how fulfillment requests reach the supplier. */
export const supplierAdapters = ["mock", "flaky-mock", "manual"] as const;
export type SupplierAdapterKey = (typeof supplierAdapters)[number];

export const suppliers = pgTable("suppliers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  status: text("status").$type<SupplierStatus>().notNull().default("active"),
  adapter: text("adapter").$type<SupplierAdapterKey>().notNull().default("mock"),
  /** Per-fulfillment handling fee the supplier charges on top of unit cost. */
  handlingFeeCents: integer("handling_fee_cents").notNull().default(0),
  defaultLeadTimeDays: integer("default_lead_time_days").notNull().default(5),
  /** ISO-3166-1 alpha-2 codes. Empty array means "ships anywhere". */
  shipsToCountries: text("ships_to_countries")
    .array()
    .notNull()
    .default(sql`ARRAY[]::text[]`),
  /** 0..1 historical success rate, used as a routing tie-breaker. */
  reliability: integer("reliability_bps").notNull().default(10_000),
  contactEmail: text("contact_email"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const productStatuses = ["draft", "active", "archived"] as const;
export type ProductStatus = (typeof productStatuses)[number];

export const products = pgTable(
  "products",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    sku: text("sku").notNull().unique(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("general"),
    imageUrl: text("image_url"),
    priceCents: integer("price_cents").notNull(),
    compareAtPriceCents: integer("compare_at_price_cents"),
    weightGrams: integer("weight_grams").notNull().default(0),
    status: text("status").$type<ProductStatus>().notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("products_status_idx").on(table.status)],
);

/** A supplier's terms for one product: what it costs us and how fast it ships. */
export const supplierOffers = pgTable(
  "supplier_offers",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    supplierId: varchar("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    productId: varchar("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    supplierSku: text("supplier_sku").notNull(),
    unitCostCents: integer("unit_cost_cents").notNull(),
    shippingCostCents: integer("shipping_cost_cents").notNull().default(0),
    stockQty: integer("stock_qty").notNull().default(0),
    leadTimeDays: integer("lead_time_days").notNull().default(5),
    active: boolean("active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("supplier_offers_supplier_product_idx").on(table.supplierId, table.productId),
    index("supplier_offers_product_idx").on(table.productId),
  ],
);

export const orderStatuses = [
  "pending",
  "routed",
  "partially_shipped",
  "shipped",
  "delivered",
  "needs_attention",
  "cancelled",
] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const orders = pgTable(
  "orders",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    orderNumber: text("order_number").notNull().unique(),
    email: text("email").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("pending"),
    currency: text("currency").notNull().default("USD"),
    subtotalCents: integer("subtotal_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    /** Landed supplier cost, filled in as fulfillments are routed. */
    supplierCostCents: integer("supplier_cost_cents").notNull().default(0),
    shippingName: text("shipping_name").notNull(),
    shippingLine1: text("shipping_line1").notNull(),
    shippingLine2: text("shipping_line2"),
    shippingCity: text("shipping_city").notNull(),
    shippingRegion: text("shipping_region"),
    shippingPostalCode: text("shipping_postal_code").notNull(),
    shippingCountry: text("shipping_country").notNull(),
    notes: text("notes"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("orders_status_idx").on(table.status)],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    orderId: varchar("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: varchar("product_id")
      .notNull()
      .references(() => products.id),
    sku: text("sku").notNull(),
    title: text("title").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)],
);

export const fulfillmentStatuses = [
  "pending",
  "submitted",
  "accepted",
  "shipped",
  "delivered",
  "failed",
  "awaiting_manual",
  "cancelled",
] as const;
export type FulfillmentStatus = (typeof fulfillmentStatuses)[number];

/** Terminal states never retried or polled again by the worker. */
export const terminalFulfillmentStatuses: readonly FulfillmentStatus[] = [
  "delivered",
  "failed",
  "cancelled",
];

/** One purchase order sent to one supplier for part (or all) of an order. */
export const fulfillments = pgTable(
  "fulfillments",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    orderId: varchar("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    supplierId: varchar("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    status: text("status").$type<FulfillmentStatus>().notNull().default("pending"),
    supplierOrderRef: text("supplier_order_ref"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    trackingUrl: text("tracking_url"),
    /** Goods cost for this shipment (excludes supplier shipping/handling). */
    itemCostCents: integer("item_cost_cents").notNull().default(0),
    shippingCostCents: integer("shipping_cost_cents").notNull().default(0),
    handlingFeeCents: integer("handling_fee_cents").notNull().default(0),
    etaDays: integer("eta_days").notNull().default(0),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastError: text("last_error"),
    /** Earliest time the worker may (re)try submission. */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    /** When the supplier accepted the PO; transit is measured from here. */
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (table) => [
    index("fulfillments_order_idx").on(table.orderId),
    index("fulfillments_status_idx").on(table.status),
  ],
);

export const fulfillmentItems = pgTable(
  "fulfillment_items",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    fulfillmentId: varchar("fulfillment_id")
      .notNull()
      .references(() => fulfillments.id, { onDelete: "cascade" }),
    orderItemId: varchar("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    productId: varchar("product_id")
      .notNull()
      .references(() => products.id),
    /** Offer whose stock was reserved, so cancellation can release it. */
    offerId: varchar("offer_id").references(() => supplierOffers.id, { onDelete: "set null" }),
    supplierSku: text("supplier_sku").notNull(),
    quantity: integer("quantity").notNull(),
    unitCostCents: integer("unit_cost_cents").notNull(),
  },
  (table) => [index("fulfillment_items_fulfillment_idx").on(table.fulfillmentId)],
);

/** Append-only audit trail; the admin order timeline reads straight from it. */
export const events = pgTable(
  "events",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    entityType: text("entity_type").notNull(),
    entityId: varchar("entity_id").notNull(),
    type: text("type").notNull(),
    message: text("message").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("events_entity_idx").on(table.entityType, table.entityId)],
);

export type Supplier = typeof suppliers.$inferSelect;
export type NewSupplier = typeof suppliers.$inferInsert;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type SupplierOffer = typeof supplierOffers.$inferSelect;
export type NewSupplierOffer = typeof supplierOffers.$inferInsert;
export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;
export type Fulfillment = typeof fulfillments.$inferSelect;
export type NewFulfillment = typeof fulfillments.$inferInsert;
export type FulfillmentItem = typeof fulfillmentItems.$inferSelect;
export type NewFulfillmentItem = typeof fulfillmentItems.$inferInsert;
export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

/* ------------------------------------------------------------------ */
/* API payload schemas                                                 */
/* ------------------------------------------------------------------ */

const countryCode = z
  .string()
  .trim()
  .length(2, "Use a 2-letter ISO country code")
  .transform((value) => value.toUpperCase());

export const shippingAddressSchema = z.object({
  name: z.string().trim().min(1).max(120),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(120),
  region: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().min(1).max(20),
  country: countryCode,
});
export type ShippingAddress = z.infer<typeof shippingAddressSchema>;

export const checkoutSchema = z.object({
  email: z.string().trim().email().max(200),
  /** Client sends product + quantity only; prices are resolved server-side. */
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "Cart is empty")
    .max(50),
  shippingAddress: shippingAddressSchema,
  notes: z.string().trim().max(1000).optional(),
});
export type CheckoutRequest = z.infer<typeof checkoutSchema>;

export const supplierInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, digits and dashes"),
  name: z.string().trim().min(1).max(120),
  status: z.enum(supplierStatuses).default("active"),
  adapter: z.enum(supplierAdapters).default("mock"),
  handlingFeeCents: z.number().int().min(0).max(100_000).default(0),
  defaultLeadTimeDays: z.number().int().min(0).max(120).default(5),
  shipsToCountries: z.array(countryCode).max(250).default([]),
  reliability: z.number().int().min(0).max(10_000).default(10_000),
  contactEmail: z.string().trim().email().max(200).optional(),
});
export type SupplierInput = z.infer<typeof supplierInputSchema>;

export const productInputSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, digits and dashes"),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(""),
  category: z.string().trim().min(1).max(60).default("general"),
  imageUrl: z.string().trim().url().max(500).optional(),
  priceCents: z.number().int().min(0).max(100_000_000),
  compareAtPriceCents: z.number().int().min(0).max(100_000_000).optional(),
  weightGrams: z.number().int().min(0).max(1_000_000).default(0),
  status: z.enum(productStatuses).default("draft"),
});
export type ProductInput = z.infer<typeof productInputSchema>;

export const supplierOfferInputSchema = z.object({
  supplierId: z.string().trim().min(1),
  productId: z.string().trim().min(1),
  supplierSku: z.string().trim().min(1).max(80),
  unitCostCents: z.number().int().min(0).max(100_000_000),
  shippingCostCents: z.number().int().min(0).max(100_000_000).default(0),
  stockQty: z.number().int().min(0).max(1_000_000).default(0),
  leadTimeDays: z.number().int().min(0).max(120).default(5),
  active: z.boolean().default(true),
});
export type SupplierOfferInput = z.infer<typeof supplierOfferInputSchema>;

/** Partial variants for PATCH endpoints. */
export const supplierPatchSchema = supplierInputSchema.partial();
export const productPatchSchema = productInputSchema.partial();
export const supplierOfferPatchSchema = supplierOfferInputSchema
  .omit({ supplierId: true, productId: true })
  .partial();
