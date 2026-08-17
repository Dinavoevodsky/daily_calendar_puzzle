import { createHash } from "crypto";
import { config } from "../config";
import type {
  ShipmentStatusRequest,
  ShipmentStatusResult,
  SubmitOrderRequest,
  SubmitOrderResult,
  SupplierAdapter,
} from "./types";

/**
 * Simulated supplier APIs. They behave like the real thing — accept a PO,
 * hand back a reference, later produce tracking — but run locally so the
 * pipeline is demonstrable without vendor credentials.
 *
 * Everything is derived deterministically from the fulfillment id, so a given
 * order always behaves the same way across restarts and across replicas.
 */

const CARRIERS = ["UPS", "USPS", "DHL", "FedEx"] as const;

/** Stable 0..1 value from a string, so "random" behaviour is reproducible. */
function hashUnit(input: string): number {
  const digest = createHash("sha256").update(input).digest();
  return digest.readUInt32BE(0) / 0xffff_ffff;
}

function reference(prefix: string, seed: string): string {
  return `${prefix}-${createHash("sha256").update(seed).digest("hex").slice(0, 10).toUpperCase()}`;
}

function trackingFor(supplierOrderRef: string) {
  const carrier = CARRIERS[Math.floor(hashUnit(`carrier:${supplierOrderRef}`) * CARRIERS.length)];
  const trackingNumber = reference("TRK", supplierOrderRef).replace("TRK-", "1Z");
  return {
    carrier,
    trackingNumber,
    trackingUrl: `https://parcelsapp.com/en/tracking/${trackingNumber}`,
  };
}

/**
 * Transit is compressed: one "day" of lead time is `simulatedDayMs` of real
 * time. A shipment leaves the warehouse a third of the way through its ETA.
 */
function progressFor(request: ShipmentStatusRequest) {
  const totalMs = Math.max(1, request.etaDays * config.simulatedDayMs);
  const elapsedMs = Date.now() - request.submittedAt.getTime();
  const shipAtMs = totalMs / 3;
  return {
    shipped: elapsedMs >= shipAtMs,
    delivered: elapsedMs >= totalMs,
    shippedAt: new Date(request.submittedAt.getTime() + shipAtMs),
    deliveredAt: new Date(request.submittedAt.getTime() + totalMs),
  };
}

function statusFromProgress(request: ShipmentStatusRequest): ShipmentStatusResult {
  const progress = progressFor(request);
  const tracking = trackingFor(request.supplierOrderRef);
  if (progress.delivered) {
    return {
      state: "delivered",
      ...tracking,
      shippedAt: progress.shippedAt,
      deliveredAt: progress.deliveredAt,
    };
  }
  if (progress.shipped) {
    return { state: "shipped", ...tracking, shippedAt: progress.shippedAt };
  }
  return { state: "processing" };
}

/** A well-behaved supplier: always accepts, always ships on time. */
export const mockAdapter: SupplierAdapter = {
  key: "mock",
  label: "Simulated API",
  async submitOrder(request: SubmitOrderRequest): Promise<SubmitOrderResult> {
    return {
      outcome: "accepted",
      supplierOrderRef: reference(request.supplier.code.toUpperCase(), request.fulfillmentId),
      etaDays: request.supplier.defaultLeadTimeDays,
    };
  },
  getShipmentStatus: async (request) => statusFromProgress(request),
};

/**
 * A supplier that intermittently fails, so retry/backoff and the
 * "needs attention" path are exercised by the demo data.
 */
export const flakyMockAdapter: SupplierAdapter = {
  key: "flaky-mock",
  label: "Simulated API (unreliable)",
  async submitOrder(request: SubmitOrderRequest): Promise<SubmitOrderResult> {
    const roll = hashUnit(`${request.fulfillmentId}:${request.attempt}`);
    if (roll < 0.35) {
      return {
        outcome: "rejected",
        retryable: true,
        message: "Supplier API timed out (simulated)",
      };
    }
    if (roll < 0.4) {
      return {
        outcome: "rejected",
        retryable: false,
        message: "Supplier rejected the SKU as discontinued (simulated)",
      };
    }
    return {
      outcome: "accepted",
      supplierOrderRef: reference(request.supplier.code.toUpperCase(), request.fulfillmentId),
      etaDays: request.supplier.defaultLeadTimeDays,
    };
  },
  getShipmentStatus: async (request) => statusFromProgress(request),
};

/** No integration: an operator places the order and fills in tracking by hand. */
export const manualAdapter: SupplierAdapter = {
  key: "manual",
  label: "Manual (no API)",
  async submitOrder(request: SubmitOrderRequest): Promise<SubmitOrderResult> {
    return {
      outcome: "manual",
      message: `Email the PO for ${request.orderNumber} to ${
        request.supplier.contactEmail ?? "the supplier"
      }`,
    };
  },
  async getShipmentStatus(): Promise<ShipmentStatusResult> {
    // Manual shipments only move when someone records tracking in the admin UI.
    return { state: "processing" };
  },
};
