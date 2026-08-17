import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Supplier, SupplierOffer } from "@shared/schema";
import { availableStock, isAvailable, routeLineItem, type OfferWithSupplier } from "./routing";

function supplier(overrides: Partial<Supplier> & { id: string }): Supplier {
  return {
    code: overrides.id,
    name: overrides.id,
    status: "active",
    adapter: "mock",
    handlingFeeCents: 0,
    defaultLeadTimeDays: 5,
    shipsToCountries: [],
    reliability: 10_000,
    contactEmail: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function offer(overrides: Partial<SupplierOffer> & { id: string; supplierId: string }): SupplierOffer {
  return {
    productId: "product-1",
    supplierSku: "SKU",
    unitCostCents: 1000,
    shippingCostCents: 0,
    stockQty: 100,
    leadTimeDays: 5,
    active: true,
    updatedAt: new Date(),
    ...overrides,
  };
}

function entry(
  supplierOverrides: Partial<Supplier> & { id: string },
  offerOverrides: Partial<SupplierOffer>,
): OfferWithSupplier {
  const s = supplier(supplierOverrides);
  return {
    supplier: s,
    offer: offer({ id: `offer-${s.id}`, supplierId: s.id, ...offerOverrides }),
  };
}

const cheapSlow = entry({ id: "cheap-slow" }, { unitCostCents: 900, leadTimeDays: 14 });
const pricyFast = entry({ id: "pricy-fast" }, { unitCostCents: 1400, leadTimeDays: 2 });

describe("routeLineItem", () => {
  it("picks the lowest landed cost under the cheapest strategy", () => {
    const decision = routeLineItem({
      productId: "product-1",
      quantity: 2,
      destinationCountry: "US",
      offers: [cheapSlow, pricyFast],
      strategy: "cheapest",
    });

    assert.equal(decision.chosen?.supplierCode, "cheap-slow");
    // 2 units at 900, no shipping or handling.
    assert.equal(decision.chosen?.landedCostCents, 1800);
  });

  it("picks the shortest lead time under the fastest strategy", () => {
    const decision = routeLineItem({
      productId: "product-1",
      quantity: 1,
      destinationCountry: "US",
      offers: [cheapSlow, pricyFast],
      strategy: "fastest",
    });

    assert.equal(decision.chosen?.supplierCode, "pricy-fast");
  });

  it("counts supplier shipping and handling in landed cost", () => {
    const withFees = entry(
      { id: "fees", handlingFeeCents: 250 },
      { unitCostCents: 800, shippingCostCents: 400 },
    );
    const decision = routeLineItem({
      productId: "product-1",
      quantity: 3,
      destinationCountry: "US",
      offers: [withFees],
      strategy: "cheapest",
    });

    assert.equal(decision.chosen?.landedCostCents, 800 * 3 + 400 + 250);
  });

  it("skips suppliers that are paused, disabled, short on stock or out of region", () => {
    const paused = entry({ id: "paused", status: "paused" }, {});
    const disabled = entry({ id: "disabled" }, { active: false });
    const short = entry({ id: "short" }, { stockQty: 1 });
    const wrongRegion = entry({ id: "eu-only", shipsToCountries: ["DE", "NL"] }, {});

    const decision = routeLineItem({
      productId: "product-1",
      quantity: 5,
      destinationCountry: "US",
      offers: [paused, disabled, short, wrongRegion],
    });

    assert.equal(decision.chosen, undefined);
    assert.equal(decision.candidates.length, 4);
    assert.ok(decision.candidates.every((candidate) => !candidate.eligible));
    assert.match(decision.unroutableReason ?? "", /paused/i);
  });

  it("explains why a line cannot be routed at all", () => {
    const decision = routeLineItem({
      productId: "product-1",
      quantity: 1,
      destinationCountry: "US",
      offers: [],
    });

    assert.equal(decision.unroutableReason, "No supplier offers this product");
  });

  it("prefers a reliable supplier over an equally priced flaky one", () => {
    const reliable = entry({ id: "reliable", reliability: 10_000 }, {});
    const flaky = entry({ id: "flaky", reliability: 7_000 }, {});

    const decision = routeLineItem({
      productId: "product-1",
      quantity: 1,
      destinationCountry: "US",
      offers: [flaky, reliable],
      strategy: "balanced",
    });

    assert.equal(decision.chosen?.supplierCode, "reliable");
  });

  it("reports every candidate it considered, chosen or not", () => {
    const decision = routeLineItem({
      productId: "product-1",
      quantity: 1,
      destinationCountry: "US",
      offers: [cheapSlow, pricyFast],
    });

    assert.equal(decision.candidates.length, 2);
    assert.ok(decision.candidates.every((candidate) => candidate.eligible));
  });
});

describe("availability", () => {
  it("ignores destination when none is given", () => {
    const euOnly = entry({ id: "eu", shipsToCountries: ["DE"] }, {});
    assert.equal(isAvailable([euOnly]), true);
    assert.equal(isAvailable([euOnly], 1, "US"), false);
    assert.equal(isAvailable([euOnly], 1, "DE"), true);
  });

  it("sums stock across sellable offers only", () => {
    const active = entry({ id: "a" }, { stockQty: 10 });
    const paused = entry({ id: "b", status: "paused" }, { stockQty: 50 });
    assert.equal(availableStock([active, paused]), 10);
  });
});
