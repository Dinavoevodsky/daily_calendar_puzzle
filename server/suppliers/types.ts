import type { ShippingAddress, Supplier, SupplierAdapterKey } from "@shared/schema";

/**
 * The integration seam. Every supplier — a real API, an EDI feed, a person
 * reading email — is reduced to "submit a purchase order" and "tell me where
 * it is". Adding a real vendor means writing one of these, not touching the
 * order pipeline.
 */

export type SupplierOrderLine = {
  supplierSku: string;
  title: string;
  quantity: number;
  unitCostCents: number;
};

export type SubmitOrderRequest = {
  fulfillmentId: string;
  orderNumber: string;
  supplier: Supplier;
  lines: SupplierOrderLine[];
  shipTo: ShippingAddress;
  email: string;
  /** 1 for the first try; adapters may use it for idempotency keys. */
  attempt: number;
};

export type SubmitOrderResult =
  | { outcome: "accepted"; supplierOrderRef: string; etaDays: number }
  /** Supplier needs a human (no API): park the shipment for an operator. */
  | { outcome: "manual"; message: string }
  /** `retryable` decides between backoff-and-retry and hard failure. */
  | { outcome: "rejected"; retryable: boolean; message: string };

export type ShipmentStatusRequest = {
  supplier: Supplier;
  supplierOrderRef: string;
  submittedAt: Date;
  etaDays: number;
};

export type ShipmentStatusResult =
  | { state: "processing" }
  | {
      state: "shipped";
      carrier: string;
      trackingNumber: string;
      trackingUrl: string;
      shippedAt: Date;
    }
  | {
      state: "delivered";
      carrier: string;
      trackingNumber: string;
      trackingUrl: string;
      shippedAt: Date;
      deliveredAt: Date;
    }
  | { state: "cancelled"; message: string };

export interface SupplierAdapter {
  readonly key: SupplierAdapterKey;
  readonly label: string;
  submitOrder(request: SubmitOrderRequest): Promise<SubmitOrderResult>;
  getShipmentStatus(request: ShipmentStatusRequest): Promise<ShipmentStatusResult>;
}
