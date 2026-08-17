import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isCancellable, rollUpOrderStatus } from "./order-status";

describe("rollUpOrderStatus", () => {
  it("stays pending until something is routed", () => {
    assert.equal(rollUpOrderStatus([], "pending"), "pending");
  });

  it("is routed once every shipment is queued", () => {
    assert.equal(rollUpOrderStatus(["pending", "submitted"], "pending"), "routed");
  });

  it("is partially shipped when one of two parcels leaves", () => {
    assert.equal(rollUpOrderStatus(["shipped", "submitted"], "routed"), "partially_shipped");
  });

  it("is shipped when every parcel is in transit", () => {
    assert.equal(rollUpOrderStatus(["shipped", "delivered"], "partially_shipped"), "shipped");
  });

  it("is delivered only when everything arrived", () => {
    assert.equal(rollUpOrderStatus(["delivered", "delivered"], "shipped"), "delivered");
  });

  it("flags any failure for a human, even alongside a delivery", () => {
    assert.equal(rollUpOrderStatus(["delivered", "failed"], "shipped"), "needs_attention");
    assert.equal(rollUpOrderStatus(["awaiting_manual"], "routed"), "needs_attention");
  });

  it("ignores cancelled shipments when judging the rest", () => {
    assert.equal(rollUpOrderStatus(["cancelled", "delivered"], "shipped"), "delivered");
  });

  it("is cancelled when every shipment is cancelled", () => {
    assert.equal(rollUpOrderStatus(["cancelled", "cancelled"], "routed"), "cancelled");
  });

  it("never resurrects a cancelled order", () => {
    assert.equal(rollUpOrderStatus(["shipped"], "cancelled"), "cancelled");
  });
});

describe("isCancellable", () => {
  it("allows cancelling before anything ships", () => {
    assert.ok(isCancellable("pending"));
    assert.ok(isCancellable("routed"));
    assert.ok(isCancellable("needs_attention"));
  });

  it("refuses once parcels are moving", () => {
    assert.ok(!isCancellable("shipped"));
    assert.ok(!isCancellable("delivered"));
    assert.ok(!isCancellable("cancelled"));
  });
});
