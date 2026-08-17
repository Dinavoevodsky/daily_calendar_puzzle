import { randomUUID } from "crypto";
import {
  type Event,
  type Fulfillment,
  type FulfillmentItem,
  type FulfillmentStatus,
  type InsertUser,
  type NewEvent,
  type NewFulfillment,
  type NewFulfillmentItem,
  type NewOrder,
  type NewOrderItem,
  type NewProduct,
  type NewSupplier,
  type NewSupplierOffer,
  type Order,
  type OrderItem,
  type OrderStatus,
  type Product,
  type ProductStatus,
  type Supplier,
  type SupplierOffer,
  type User,
} from "@shared/schema";

export type ProductFilter = { status?: ProductStatus };
export type OfferFilter = { productId?: string; supplierId?: string; activeOnly?: boolean };
export type OrderFilter = { status?: OrderStatus; limit?: number };
export type FulfillmentFilter = {
  orderId?: string;
  supplierId?: string;
  statuses?: readonly FulfillmentStatus[];
};
export type EventFilter = { entityType?: string; entityId?: string; limit?: number };

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  listSuppliers(): Promise<Supplier[]>;
  getSupplier(id: string): Promise<Supplier | undefined>;
  getSupplierByCode(code: string): Promise<Supplier | undefined>;
  createSupplier(supplier: NewSupplier): Promise<Supplier>;
  updateSupplier(id: string, patch: Partial<NewSupplier>): Promise<Supplier | undefined>;

  listProducts(filter?: ProductFilter): Promise<Product[]>;
  getProduct(id: string): Promise<Product | undefined>;
  getProductBySlug(slug: string): Promise<Product | undefined>;
  getProductBySku(sku: string): Promise<Product | undefined>;
  createProduct(product: NewProduct): Promise<Product>;
  updateProduct(id: string, patch: Partial<NewProduct>): Promise<Product | undefined>;

  listOffers(filter?: OfferFilter): Promise<SupplierOffer[]>;
  getOffer(id: string): Promise<SupplierOffer | undefined>;
  createOffer(offer: NewSupplierOffer): Promise<SupplierOffer>;
  updateOffer(id: string, patch: Partial<NewSupplierOffer>): Promise<SupplierOffer | undefined>;
  /**
   * Atomically move stock for an offer. Returns undefined when the offer is
   * missing or the change would take stock below zero, so callers can treat a
   * miss as "someone else took the last unit".
   */
  adjustOfferStock(id: string, delta: number): Promise<SupplierOffer | undefined>;

  createOrder(order: NewOrder): Promise<Order>;
  getOrder(id: string): Promise<Order | undefined>;
  getOrderByNumber(orderNumber: string): Promise<Order | undefined>;
  listOrders(filter?: OrderFilter): Promise<Order[]>;
  updateOrder(id: string, patch: Partial<NewOrder>): Promise<Order | undefined>;

  createOrderItems(items: NewOrderItem[]): Promise<OrderItem[]>;
  listOrderItems(orderId: string): Promise<OrderItem[]>;

  createFulfillment(fulfillment: NewFulfillment): Promise<Fulfillment>;
  getFulfillment(id: string): Promise<Fulfillment | undefined>;
  listFulfillments(filter?: FulfillmentFilter): Promise<Fulfillment[]>;
  updateFulfillment(id: string, patch: Partial<NewFulfillment>): Promise<Fulfillment | undefined>;

  createFulfillmentItems(items: NewFulfillmentItem[]): Promise<FulfillmentItem[]>;
  listFulfillmentItems(fulfillmentId: string): Promise<FulfillmentItem[]>;

  recordEvent(event: NewEvent): Promise<Event>;
  listEvents(filter?: EventFilter): Promise<Event[]>;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function byNewestFirst<T extends { createdAt?: Date; placedAt?: Date }>(a: T, b: T): number {
  const left = (a.placedAt ?? a.createdAt ?? new Date(0)).getTime();
  const right = (b.placedAt ?? b.createdAt ?? new Date(0)).getTime();
  return right - left;
}

/**
 * In-memory storage. This is the default implementation so the whole system —
 * catalog, routing, fulfillment worker — runs with no database configured.
 * Set DATABASE_URL to swap in the Postgres implementation instead.
 */
export class MemStorage implements IStorage {
  private users = new Map<string, User>();
  private suppliers = new Map<string, Supplier>();
  private products = new Map<string, Product>();
  private offers = new Map<string, SupplierOffer>();
  private orders = new Map<string, Order>();
  private orderItems = new Map<string, OrderItem>();
  private fulfillments = new Map<string, Fulfillment>();
  private fulfillmentItems = new Map<string, FulfillmentItem>();
  private events = new Map<string, Event>();

  async getUser(id: string): Promise<User | undefined> {
    return clone(this.users.get(id));
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return clone(Array.from(this.users.values()).find((user) => user.username === username));
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const user: User = { ...insertUser, id: randomUUID() };
    this.users.set(user.id, user);
    return clone(user);
  }

  async listSuppliers(): Promise<Supplier[]> {
    return clone(Array.from(this.suppliers.values()).sort((a, b) => a.name.localeCompare(b.name)));
  }

  async getSupplier(id: string): Promise<Supplier | undefined> {
    return clone(this.suppliers.get(id));
  }

  async getSupplierByCode(code: string): Promise<Supplier | undefined> {
    return clone(Array.from(this.suppliers.values()).find((supplier) => supplier.code === code));
  }

  async createSupplier(supplier: NewSupplier): Promise<Supplier> {
    const row: Supplier = {
      id: supplier.id ?? randomUUID(),
      code: supplier.code,
      name: supplier.name,
      status: supplier.status ?? "active",
      adapter: supplier.adapter ?? "mock",
      handlingFeeCents: supplier.handlingFeeCents ?? 0,
      defaultLeadTimeDays: supplier.defaultLeadTimeDays ?? 5,
      shipsToCountries: supplier.shipsToCountries ?? [],
      reliability: supplier.reliability ?? 10_000,
      contactEmail: supplier.contactEmail ?? null,
      createdAt: supplier.createdAt ?? new Date(),
    };
    this.suppliers.set(row.id, row);
    return clone(row);
  }

  async updateSupplier(id: string, patch: Partial<NewSupplier>): Promise<Supplier | undefined> {
    const current = this.suppliers.get(id);
    if (!current) return undefined;
    const next: Supplier = { ...current, ...stripUndefined(patch), id: current.id };
    this.suppliers.set(id, next);
    return clone(next);
  }

  async listProducts(filter: ProductFilter = {}): Promise<Product[]> {
    const rows = Array.from(this.products.values())
      .filter((product) => (filter.status ? product.status === filter.status : true))
      .sort((a, b) => a.title.localeCompare(b.title));
    return clone(rows);
  }

  async getProduct(id: string): Promise<Product | undefined> {
    return clone(this.products.get(id));
  }

  async getProductBySlug(slug: string): Promise<Product | undefined> {
    return clone(Array.from(this.products.values()).find((product) => product.slug === slug));
  }

  async getProductBySku(sku: string): Promise<Product | undefined> {
    return clone(Array.from(this.products.values()).find((product) => product.sku === sku));
  }

  async createProduct(product: NewProduct): Promise<Product> {
    const row: Product = {
      id: product.id ?? randomUUID(),
      sku: product.sku,
      slug: product.slug,
      title: product.title,
      description: product.description ?? "",
      category: product.category ?? "general",
      imageUrl: product.imageUrl ?? null,
      priceCents: product.priceCents,
      compareAtPriceCents: product.compareAtPriceCents ?? null,
      weightGrams: product.weightGrams ?? 0,
      status: product.status ?? "draft",
      createdAt: product.createdAt ?? new Date(),
    };
    this.products.set(row.id, row);
    return clone(row);
  }

  async updateProduct(id: string, patch: Partial<NewProduct>): Promise<Product | undefined> {
    const current = this.products.get(id);
    if (!current) return undefined;
    const next: Product = { ...current, ...stripUndefined(patch), id: current.id };
    this.products.set(id, next);
    return clone(next);
  }

  async listOffers(filter: OfferFilter = {}): Promise<SupplierOffer[]> {
    const rows = Array.from(this.offers.values()).filter((offer) => {
      if (filter.productId && offer.productId !== filter.productId) return false;
      if (filter.supplierId && offer.supplierId !== filter.supplierId) return false;
      if (filter.activeOnly && !offer.active) return false;
      return true;
    });
    return clone(rows);
  }

  async getOffer(id: string): Promise<SupplierOffer | undefined> {
    return clone(this.offers.get(id));
  }

  async createOffer(offer: NewSupplierOffer): Promise<SupplierOffer> {
    const row: SupplierOffer = {
      id: offer.id ?? randomUUID(),
      supplierId: offer.supplierId,
      productId: offer.productId,
      supplierSku: offer.supplierSku,
      unitCostCents: offer.unitCostCents,
      shippingCostCents: offer.shippingCostCents ?? 0,
      stockQty: offer.stockQty ?? 0,
      leadTimeDays: offer.leadTimeDays ?? 5,
      active: offer.active ?? true,
      updatedAt: offer.updatedAt ?? new Date(),
    };
    this.offers.set(row.id, row);
    return clone(row);
  }

  async updateOffer(
    id: string,
    patch: Partial<NewSupplierOffer>,
  ): Promise<SupplierOffer | undefined> {
    const current = this.offers.get(id);
    if (!current) return undefined;
    const next: SupplierOffer = {
      ...current,
      ...stripUndefined(patch),
      id: current.id,
      updatedAt: new Date(),
    };
    this.offers.set(id, next);
    return clone(next);
  }

  async adjustOfferStock(id: string, delta: number): Promise<SupplierOffer | undefined> {
    const current = this.offers.get(id);
    if (!current) return undefined;
    const stockQty = current.stockQty + delta;
    if (stockQty < 0) return undefined;
    const next: SupplierOffer = { ...current, stockQty, updatedAt: new Date() };
    this.offers.set(id, next);
    return clone(next);
  }

  async createOrder(order: NewOrder): Promise<Order> {
    const now = new Date();
    const row: Order = {
      id: order.id ?? randomUUID(),
      orderNumber: order.orderNumber,
      email: order.email,
      status: order.status ?? "pending",
      currency: order.currency ?? "USD",
      subtotalCents: order.subtotalCents,
      shippingCents: order.shippingCents ?? 0,
      taxCents: order.taxCents ?? 0,
      totalCents: order.totalCents,
      supplierCostCents: order.supplierCostCents ?? 0,
      shippingName: order.shippingName,
      shippingLine1: order.shippingLine1,
      shippingLine2: order.shippingLine2 ?? null,
      shippingCity: order.shippingCity,
      shippingRegion: order.shippingRegion ?? null,
      shippingPostalCode: order.shippingPostalCode,
      shippingCountry: order.shippingCountry,
      notes: order.notes ?? null,
      placedAt: order.placedAt ?? now,
      updatedAt: order.updatedAt ?? now,
    };
    this.orders.set(row.id, row);
    return clone(row);
  }

  async getOrder(id: string): Promise<Order | undefined> {
    return clone(this.orders.get(id));
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | undefined> {
    return clone(Array.from(this.orders.values()).find((o) => o.orderNumber === orderNumber));
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    const rows = Array.from(this.orders.values())
      .filter((order) => (filter.status ? order.status === filter.status : true))
      .sort(byNewestFirst);
    return clone(filter.limit ? rows.slice(0, filter.limit) : rows);
  }

  async updateOrder(id: string, patch: Partial<NewOrder>): Promise<Order | undefined> {
    const current = this.orders.get(id);
    if (!current) return undefined;
    const next: Order = {
      ...current,
      ...stripUndefined(patch),
      id: current.id,
      updatedAt: new Date(),
    };
    this.orders.set(id, next);
    return clone(next);
  }

  async createOrderItems(items: NewOrderItem[]): Promise<OrderItem[]> {
    const rows = items.map<OrderItem>((item) => ({
      id: item.id ?? randomUUID(),
      orderId: item.orderId,
      productId: item.productId,
      sku: item.sku,
      title: item.title,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      totalCents: item.totalCents,
    }));
    for (const row of rows) this.orderItems.set(row.id, row);
    return clone(rows);
  }

  async listOrderItems(orderId: string): Promise<OrderItem[]> {
    return clone(Array.from(this.orderItems.values()).filter((item) => item.orderId === orderId));
  }

  async createFulfillment(fulfillment: NewFulfillment): Promise<Fulfillment> {
    const now = new Date();
    const row: Fulfillment = {
      id: fulfillment.id ?? randomUUID(),
      orderId: fulfillment.orderId,
      supplierId: fulfillment.supplierId,
      status: fulfillment.status ?? "pending",
      supplierOrderRef: fulfillment.supplierOrderRef ?? null,
      carrier: fulfillment.carrier ?? null,
      trackingNumber: fulfillment.trackingNumber ?? null,
      trackingUrl: fulfillment.trackingUrl ?? null,
      itemCostCents: fulfillment.itemCostCents ?? 0,
      shippingCostCents: fulfillment.shippingCostCents ?? 0,
      handlingFeeCents: fulfillment.handlingFeeCents ?? 0,
      etaDays: fulfillment.etaDays ?? 0,
      attemptCount: fulfillment.attemptCount ?? 0,
      lastError: fulfillment.lastError ?? null,
      nextAttemptAt: fulfillment.nextAttemptAt ?? null,
      submittedAt: fulfillment.submittedAt ?? null,
      createdAt: fulfillment.createdAt ?? now,
      updatedAt: fulfillment.updatedAt ?? now,
      shippedAt: fulfillment.shippedAt ?? null,
      deliveredAt: fulfillment.deliveredAt ?? null,
    };
    this.fulfillments.set(row.id, row);
    return clone(row);
  }

  async getFulfillment(id: string): Promise<Fulfillment | undefined> {
    return clone(this.fulfillments.get(id));
  }

  async listFulfillments(filter: FulfillmentFilter = {}): Promise<Fulfillment[]> {
    const rows = Array.from(this.fulfillments.values())
      .filter((fulfillment) => {
        if (filter.orderId && fulfillment.orderId !== filter.orderId) return false;
        if (filter.supplierId && fulfillment.supplierId !== filter.supplierId) return false;
        if (filter.statuses && !filter.statuses.includes(fulfillment.status)) return false;
        return true;
      })
      .sort(byNewestFirst);
    return clone(rows);
  }

  async updateFulfillment(
    id: string,
    patch: Partial<NewFulfillment>,
  ): Promise<Fulfillment | undefined> {
    const current = this.fulfillments.get(id);
    if (!current) return undefined;
    const next: Fulfillment = {
      ...current,
      ...stripUndefined(patch),
      id: current.id,
      updatedAt: new Date(),
    };
    this.fulfillments.set(id, next);
    return clone(next);
  }

  async createFulfillmentItems(items: NewFulfillmentItem[]): Promise<FulfillmentItem[]> {
    const rows = items.map<FulfillmentItem>((item) => ({
      id: item.id ?? randomUUID(),
      fulfillmentId: item.fulfillmentId,
      orderItemId: item.orderItemId,
      productId: item.productId,
      offerId: item.offerId ?? null,
      supplierSku: item.supplierSku,
      quantity: item.quantity,
      unitCostCents: item.unitCostCents,
    }));
    for (const row of rows) this.fulfillmentItems.set(row.id, row);
    return clone(rows);
  }

  async listFulfillmentItems(fulfillmentId: string): Promise<FulfillmentItem[]> {
    return clone(
      Array.from(this.fulfillmentItems.values()).filter(
        (item) => item.fulfillmentId === fulfillmentId,
      ),
    );
  }

  async recordEvent(event: NewEvent): Promise<Event> {
    const row: Event = {
      id: event.id ?? randomUUID(),
      entityType: event.entityType,
      entityId: event.entityId,
      type: event.type,
      message: event.message,
      data: event.data ?? null,
      createdAt: event.createdAt ?? new Date(),
    };
    this.events.set(row.id, row);
    return clone(row);
  }

  async listEvents(filter: EventFilter = {}): Promise<Event[]> {
    const rows = Array.from(this.events.values())
      .filter((event) => {
        if (filter.entityType && event.entityType !== filter.entityType) return false;
        if (filter.entityId && event.entityId !== filter.entityId) return false;
        return true;
      })
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return clone(filter.limit ? rows.slice(-filter.limit) : rows);
  }
}

/** Drops keys explicitly set to undefined so a patch never blanks a column. */
function stripUndefined<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
