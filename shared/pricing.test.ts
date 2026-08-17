import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeMargin,
  CUSTOMER_SHIPPING_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  formatMoney,
  shippingForSubtotal,
  suggestRetailPrice,
} from "./pricing";

describe("shippingForSubtotal", () => {
  it("charges flat shipping below the free threshold", () => {
    assert.equal(shippingForSubtotal(FREE_SHIPPING_THRESHOLD_CENTS - 1), CUSTOMER_SHIPPING_CENTS);
  });

  it("ships free at and above the threshold", () => {
    assert.equal(shippingForSubtotal(FREE_SHIPPING_THRESHOLD_CENTS), 0);
    assert.equal(shippingForSubtotal(FREE_SHIPPING_THRESHOLD_CENTS + 5000), 0);
  });

  it("charges nothing for an empty basket", () => {
    assert.equal(shippingForSubtotal(0), 0);
  });
});

describe("suggestRetailPrice", () => {
  it("marks cost up and lands on a charm price", () => {
    // 2000 + 60% = 3200, +200 flat = 3400, rounded up to 3400, minus 1.
    assert.equal(suggestRetailPrice(2000), 3399);
  });

  it("always clears the landed cost", () => {
    for (const cost of [1, 99, 1234, 98_765]) {
      assert.ok(suggestRetailPrice(cost) > cost, `suggested price must beat cost ${cost}`);
    }
  });

  it("returns zero for a zero cost rather than a negative charm price", () => {
    assert.equal(suggestRetailPrice(0), 0);
  });

  it("honours a custom rule", () => {
    const price = suggestRetailPrice(1000, {
      marginBps: 10_000,
      flatMarkupCents: 0,
      roundToCents: 500,
      charmCents: 5,
    });
    assert.equal(price, 1995);
  });
});

describe("computeMargin", () => {
  it("reports profit and margin in basis points", () => {
    assert.deepEqual(computeMargin(10_000, 4_000), { profitCents: 6_000, marginBps: 6_000 });
  });

  it("handles a loss", () => {
    const { profitCents, marginBps } = computeMargin(1_000, 1_500);
    assert.equal(profitCents, -500);
    assert.equal(marginBps, -5_000);
  });

  it("does not divide by zero on a zero-revenue order", () => {
    assert.deepEqual(computeMargin(0, 500), { profitCents: -500, marginBps: 0 });
  });
});

describe("formatMoney", () => {
  it("renders cents as currency", () => {
    assert.equal(formatMoney(4899), "$48.99");
  });
});
