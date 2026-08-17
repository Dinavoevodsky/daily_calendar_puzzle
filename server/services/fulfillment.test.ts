import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

// Compress the simulated supplier clock and disable backoff so the pipeline can
// be stepped synchronously. Must be set before the modules read config.
process.env.SEED_DEMO_DATA = "false";
process.env.FULFILLMENT_WORKER = "false";
process.env.SIMULATED_DAY_MS = "60";
process.env.FULFILLMENT_RETRY_BACKOFF_MS = "0";
process.env.FULFILLMENT_MAX_ATTEMPTS = "2";
delete process.env.DATABASE_URL;

const { storage } = await import("../db");
const { createOrder, CheckoutError } = await import("./orders");
const { cancelOrder, runFulfillmentTick, syncShipmentStatuses } = await import("./fulfillment");
const { registerAdapter } = await import("../suppliers/registry");

type SupplierSpec = {
  name?: string;
  handlingFeeCents?: number;
  defaultLeadTimeDays?: number;
  shipsToCountries?: string[];
  adapter?: "mock" | "flaky-mock" | "manual";
};

async function makeSupplier(spec: SupplierSpec = {}) {
  const code = `sup-${randomUUID().slice(0, 8)}`;
  return storage.createSupplier({
    code,
    name: spec.name ?? code,
    adapter: spec.adapter ?? "mock",
    handlingFeeCents: spec.handlingFeeCents ?? 0,
    defaultLeadTimeDays: spec.defaultLeadTimeDays ?? 2,
    shipsToCountries: spec.shipsToCountries ?? [],
    reliability: 10_000,
  });
}

async function makeProduct(priceCents = 5000) {
  const key = randomUUID().slice(0, 8);
  return storage.createProduct({
    sku: `SKU-${key}`,
    slug: `product-${key}`,
    title: `Product ${key}`,
    priceCents,
    status: "active",
  });
}

async function makeOffer(
  supplierId: string,
  productId: string,
  spec: { unitCostCents?: number; stockQty?: number; leadTimeDays?: number; shippingCostCents?: number } = {},
) {
  return storage.createOffer({
    supplierId,
    productId,
    supplierSku: `S-${randomUUID().slice(0, 6)}`,
    unitCostCents: spec.unitCostCents ?? 1000,
    shippingCostCents: spec.shippingCostCents ?? 0,
    stockQty: spec.stockQty ?? 50,
    leadTimeDays: spec.leadTimeDays ?? 2,
    active: true,
  });
}

const address = {
  name: "Ada Lovelace",
  line1: "12 Analytical Way",
  city: "London",
  postalCode: "EC1A 1BB",
  country: "GB",
};

function checkout(items: { productId: string; quantity: number }[], country = "GB") {
  return createOrder({
    email: "buyer@example.com",
    items,
    shippingAddress: { ...address, country },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("checkout and routing", () => {
  it("prices from the catalog and opens one purchase order per supplier", async () => {
    const [cheap, fast] = await Promise.all([makeSupplier(), makeSupplier()]);
    const [boardA, boardB] = await Promise.all([makeProduct(4000), makeProduct(2500)]);
    await makeOffer(cheap.id, boardA.id, { unitCostCents: 1000 });
    await makeOffer(fast.id, boardA.id, { unitCostCents: 2000 });
    await makeOffer(fast.id, boardB.id, { unitCostCents: 800 });

    const { order, unroutable } = await checkout([
      { productId: boardA.id, quantity: 2 },
      { productId: boardB.id, quantity: 1 },
    ]);

    assert.deepEqual(unroutable, []);
    // 2 × 4000 + 1 × 2500, over the free shipping threshold.
    assert.equal(order.subtotalCents, 10_500);
    assert.equal(order.shippingCents, 0);
    assert.equal(order.totalCents, 10_500);
    assert.equal(order.status, "routed");
    assert.equal(order.shipments.length, 2);
  });

  it("reserves supplier stock at routing time", async () => {
    const supplier = await makeSupplier();
    const product = await makeProduct();
    const offer = await makeOffer(supplier.id, product.id, { stockQty: 10 });

    await checkout([{ productId: product.id, quantity: 3 }]);

    const after = await storage.getOffer(offer.id);
    assert.equal(after?.stockQty, 7);
  });

  it("falls back to a supplier that ships to the destination", async () => {
    const euOnly = await makeSupplier({ shipsToCountries: ["DE"], name: "EU only" });
    const global = await makeSupplier({ name: "Global" });
    const product = await makeProduct();
    await makeOffer(euOnly.id, product.id, { unitCostCents: 500 });
    await makeOffer(global.id, product.id, { unitCostCents: 1500 });

    const { order } = await checkout([{ productId: product.id, quantity: 1 }], "GB");

    assert.equal(order.shipments.length, 1);
    assert.equal(order.shipments[0].supplierName, "Global");
  });

  it("rejects checkout when no supplier can cover the quantity", async () => {
    const supplier = await makeSupplier();
    const product = await makeProduct();
    await makeOffer(supplier.id, product.id, { stockQty: 2 });

    await assert.rejects(
      () => checkout([{ productId: product.id, quantity: 5 }]),
      (error: unknown) => error instanceof CheckoutError && error.status === 409,
    );
  });

  it("merges duplicate lines before checking stock", async () => {
    const supplier = await makeSupplier();
    const product = await makeProduct();
    await makeOffer(supplier.id, product.id, { stockQty: 3 });

    await assert.rejects(
      () => checkout([
        { productId: product.id, quantity: 2 },
        { productId: product.id, quantity: 2 },
      ]),
      (error: unknown) => error instanceof CheckoutError && error.status === 409,
    );
  });
});

describe("fulfillment pipeline", () => {
  it("submits purchase orders, then records tracking and delivery", async () => {
    const supplier = await makeSupplier({ defaultLeadTimeDays: 2 });
    const product = await makeProduct();
    await makeOffer(supplier.id, product.id, {});

    const { order } = await checkout([{ productId: product.id, quantity: 1 }]);
    const orderRow = await storage.getOrderByNumber(order.orderNumber);
    assert.ok(orderRow);

    await runFulfillmentTick();

    let [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
    assert.equal(fulfillment.status, "submitted");
    assert.ok(fulfillment.supplierOrderRef);

    // 2 simulated days at 60 ms each; a third of the way in the parcel moves.
    await sleep(60);
    await syncShipmentStatuses();
    [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
    assert.equal(fulfillment.status, "shipped");
    assert.ok(fulfillment.trackingNumber);

    await sleep(90);
    await syncShipmentStatuses();
    [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
    assert.equal(fulfillment.status, "delivered");
    assert.equal((await storage.getOrder(orderRow.id))?.status, "delivered");
  });

  it("parks orders from manual suppliers for an operator", async () => {
    const supplier = await makeSupplier({ adapter: "manual" });
    const product = await makeProduct();
    await makeOffer(supplier.id, product.id, {});

    const { order } = await checkout([{ productId: product.id, quantity: 1 }]);
    const orderRow = await storage.getOrderByNumber(order.orderNumber);
    assert.ok(orderRow);

    await runFulfillmentTick();

    const [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
    assert.equal(fulfillment.status, "awaiting_manual");
    assert.equal((await storage.getOrder(orderRow.id))?.status, "needs_attention");
  });

  it("retries a failing supplier, then fails the shipment and frees the stock", async () => {
    const restore = registerAdapter("mock", {
      key: "mock",
      label: "always down",
      async submitOrder() {
        return { outcome: "rejected", retryable: true, message: "supplier down" };
      },
      async getShipmentStatus() {
        return { state: "processing" };
      },
    });

    try {
      const supplier = await makeSupplier();
      const product = await makeProduct();
      const offer = await makeOffer(supplier.id, product.id, { stockQty: 4 });

      const { order } = await checkout([{ productId: product.id, quantity: 2 }]);
      const orderRow = await storage.getOrderByNumber(order.orderNumber);
      assert.ok(orderRow);
      assert.equal((await storage.getOffer(offer.id))?.stockQty, 2);

      // First attempt schedules a retry, the second exhausts FULFILLMENT_MAX_ATTEMPTS.
      await runFulfillmentTick();
      let [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
      assert.equal(fulfillment.status, "pending");
      assert.equal(fulfillment.attemptCount, 1);

      await runFulfillmentTick();
      [fulfillment] = await storage.listFulfillments({ orderId: orderRow.id });
      assert.equal(fulfillment.status, "failed");
      assert.match(fulfillment.lastError ?? "", /supplier down/);

      // Reserved units go back on the shelf and a human is told.
      assert.equal((await storage.getOffer(offer.id))?.stockQty, 4);
      assert.equal((await storage.getOrder(orderRow.id))?.status, "needs_attention");
    } finally {
      restore();
    }
  });

  it("releases reserved stock when an order is cancelled", async () => {
    const supplier = await makeSupplier();
    const product = await makeProduct();
    const offer = await makeOffer(supplier.id, product.id, { stockQty: 6 });

    const { order } = await checkout([{ productId: product.id, quantity: 4 }]);
    const orderRow = await storage.getOrderByNumber(order.orderNumber);
    assert.ok(orderRow);
    assert.equal((await storage.getOffer(offer.id))?.stockQty, 2);

    await cancelOrder(orderRow.id, "Customer changed their mind");

    assert.equal((await storage.getOffer(offer.id))?.stockQty, 6);
    assert.equal((await storage.getOrder(orderRow.id))?.status, "cancelled");
  });
});
