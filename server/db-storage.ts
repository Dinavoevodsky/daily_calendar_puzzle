import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import {
  events,
  fulfillmentItems,
  fulfillments,
  orderItems,
  orders,
  products,
  supplierOffers,
  suppliers,
  users,
  type Event,
  type Fulfillment,
  type FulfillmentItem,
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
  type Product,
  type Supplier,
  type SupplierOffer,
  type User,
} from "@shared/schema";
import type {
  EventFilter,
  FulfillmentFilter,
  IStorage,
  OfferFilter,
  OrderFilter,
  ProductFilter,
} from "./storage";

/** Combines filters, skipping the ones that were not supplied. */
function allOf(conditions: (SQL | undefined)[]): SQL | undefined {
  const present = conditions.filter((condition): condition is SQL => condition !== undefined);
  if (present.length === 0) return undefined;
  return present.length === 1 ? present[0] : and(...present);
}

/** Postgres-backed storage, used when DATABASE_URL is configured. */
export class DbStorage implements IStorage {
  private readonly db: NodePgDatabase;

  constructor(private readonly pool: pg.Pool) {
    this.db = drizzle(pool);
  }

  static fromUrl(connectionString: string): DbStorage {
    return new DbStorage(new pg.Pool({ connectionString }));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async getUser(id: string): Promise<User | undefined> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return row;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [row] = await this.db.select().from(users).where(eq(users.username, username)).limit(1);
    return row;
  }

  async createUser(user: InsertUser): Promise<User> {
    const [row] = await this.db.insert(users).values(user).returning();
    return row;
  }

  async listSuppliers(): Promise<Supplier[]> {
    return this.db.select().from(suppliers).orderBy(suppliers.name);
  }

  async getSupplier(id: string): Promise<Supplier | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    return row;
  }

  async getSupplierByCode(code: string): Promise<Supplier | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.code, code)).limit(1);
    return row;
  }

  async createSupplier(supplier: NewSupplier): Promise<Supplier> {
    const [row] = await this.db.insert(suppliers).values(supplier).returning();
    return row;
  }

  async updateSupplier(id: string, patch: Partial<NewSupplier>): Promise<Supplier | undefined> {
    const [row] = await this.db
      .update(suppliers)
      .set(patch)
      .where(eq(suppliers.id, id))
      .returning();
    return row;
  }

  async listProducts(filter: ProductFilter = {}): Promise<Product[]> {
    const where = filter.status ? eq(products.status, filter.status) : undefined;
    return this.db.select().from(products).where(where).orderBy(products.title);
  }

  async getProduct(id: string): Promise<Product | undefined> {
    const [row] = await this.db.select().from(products).where(eq(products.id, id)).limit(1);
    return row;
  }

  async getProductBySlug(slug: string): Promise<Product | undefined> {
    const [row] = await this.db.select().from(products).where(eq(products.slug, slug)).limit(1);
    return row;
  }

  async getProductBySku(sku: string): Promise<Product | undefined> {
    const [row] = await this.db.select().from(products).where(eq(products.sku, sku)).limit(1);
    return row;
  }

  async createProduct(product: NewProduct): Promise<Product> {
    const [row] = await this.db.insert(products).values(product).returning();
    return row;
  }

  async updateProduct(id: string, patch: Partial<NewProduct>): Promise<Product | undefined> {
    const [row] = await this.db.update(products).set(patch).where(eq(products.id, id)).returning();
    return row;
  }

  async listOffers(filter: OfferFilter = {}): Promise<SupplierOffer[]> {
    const where = allOf([
      filter.productId ? eq(supplierOffers.productId, filter.productId) : undefined,
      filter.supplierId ? eq(supplierOffers.supplierId, filter.supplierId) : undefined,
      filter.activeOnly ? eq(supplierOffers.active, true) : undefined,
    ]);
    return this.db.select().from(supplierOffers).where(where);
  }

  async getOffer(id: string): Promise<SupplierOffer | undefined> {
    const [row] = await this.db
      .select()
      .from(supplierOffers)
      .where(eq(supplierOffers.id, id))
      .limit(1);
    return row;
  }

  async createOffer(offer: NewSupplierOffer): Promise<SupplierOffer> {
    const [row] = await this.db.insert(supplierOffers).values(offer).returning();
    return row;
  }

  async updateOffer(
    id: string,
    patch: Partial<NewSupplierOffer>,
  ): Promise<SupplierOffer | undefined> {
    const [row] = await this.db
      .update(supplierOffers)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(supplierOffers.id, id))
      .returning();
    return row;
  }

  async adjustOfferStock(id: string, delta: number): Promise<SupplierOffer | undefined> {
    // The stock guard lives in the WHERE clause so concurrent checkouts cannot
    // both claim the last unit.
    const [row] = await this.db
      .update(supplierOffers)
      .set({
        stockQty: sql`${supplierOffers.stockQty} + ${delta}`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(supplierOffers.id, id), sql`${supplierOffers.stockQty} + ${delta} >= 0`),
      )
      .returning();
    return row;
  }

  async createOrder(order: NewOrder): Promise<Order> {
    const [row] = await this.db.insert(orders).values(order).returning();
    return row;
  }

  async getOrder(id: string): Promise<Order | undefined> {
    const [row] = await this.db.select().from(orders).where(eq(orders.id, id)).limit(1);
    return row;
  }

  async getOrderByNumber(orderNumber: string): Promise<Order | undefined> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber))
      .limit(1);
    return row;
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    const where = filter.status ? eq(orders.status, filter.status) : undefined;
    const query = this.db.select().from(orders).where(where).orderBy(desc(orders.placedAt));
    return filter.limit ? query.limit(filter.limit) : query;
  }

  async updateOrder(id: string, patch: Partial<NewOrder>): Promise<Order | undefined> {
    const [row] = await this.db
      .update(orders)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(orders.id, id))
      .returning();
    return row;
  }

  async createOrderItems(items: NewOrderItem[]): Promise<OrderItem[]> {
    if (items.length === 0) return [];
    return this.db.insert(orderItems).values(items).returning();
  }

  async listOrderItems(orderId: string): Promise<OrderItem[]> {
    return this.db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  }

  async createFulfillment(fulfillment: NewFulfillment): Promise<Fulfillment> {
    const [row] = await this.db.insert(fulfillments).values(fulfillment).returning();
    return row;
  }

  async getFulfillment(id: string): Promise<Fulfillment | undefined> {
    const [row] = await this.db
      .select()
      .from(fulfillments)
      .where(eq(fulfillments.id, id))
      .limit(1);
    return row;
  }

  async listFulfillments(filter: FulfillmentFilter = {}): Promise<Fulfillment[]> {
    const where = allOf([
      filter.orderId ? eq(fulfillments.orderId, filter.orderId) : undefined,
      filter.supplierId ? eq(fulfillments.supplierId, filter.supplierId) : undefined,
      filter.statuses?.length ? inArray(fulfillments.status, [...filter.statuses]) : undefined,
    ]);
    return this.db
      .select()
      .from(fulfillments)
      .where(where)
      .orderBy(desc(fulfillments.createdAt));
  }

  async updateFulfillment(
    id: string,
    patch: Partial<NewFulfillment>,
  ): Promise<Fulfillment | undefined> {
    const [row] = await this.db
      .update(fulfillments)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(fulfillments.id, id))
      .returning();
    return row;
  }

  async createFulfillmentItems(items: NewFulfillmentItem[]): Promise<FulfillmentItem[]> {
    if (items.length === 0) return [];
    return this.db.insert(fulfillmentItems).values(items).returning();
  }

  async listFulfillmentItems(fulfillmentId: string): Promise<FulfillmentItem[]> {
    return this.db
      .select()
      .from(fulfillmentItems)
      .where(eq(fulfillmentItems.fulfillmentId, fulfillmentId));
  }

  async recordEvent(event: NewEvent): Promise<Event> {
    const [row] = await this.db.insert(events).values(event).returning();
    return row;
  }

  async listEvents(filter: EventFilter = {}): Promise<Event[]> {
    const where = allOf([
      filter.entityType ? eq(events.entityType, filter.entityType) : undefined,
      filter.entityId ? eq(events.entityId, filter.entityId) : undefined,
    ]);
    const rows = await this.db
      .select()
      .from(events)
      .where(where)
      .orderBy(desc(events.createdAt))
      .limit(filter.limit ?? 500);
    return rows.reverse();
  }
}
