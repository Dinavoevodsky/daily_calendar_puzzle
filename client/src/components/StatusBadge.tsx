import type { FulfillmentStatus, OrderStatus } from "@shared/schema";
import { cn } from "@/lib/utils";

/** Shared status vocabulary so an order reads the same everywhere it appears. */

const ORDER_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  routed: "Routed to suppliers",
  partially_shipped: "Partially shipped",
  shipped: "Shipped",
  delivered: "Delivered",
  needs_attention: "Needs attention",
  cancelled: "Cancelled",
};

const FULFILLMENT_LABELS: Record<FulfillmentStatus, string> = {
  pending: "Queued",
  submitted: "Sent to supplier",
  accepted: "Accepted",
  shipped: "In transit",
  delivered: "Delivered",
  failed: "Failed",
  awaiting_manual: "Awaiting operator",
  cancelled: "Cancelled",
};

type Tone = "neutral" | "progress" | "good" | "warn" | "bad";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  progress: "bg-sky-100 text-sky-900 border-sky-200",
  good: "bg-emerald-100 text-emerald-900 border-emerald-200",
  warn: "bg-amber-100 text-amber-900 border-amber-200",
  bad: "bg-red-100 text-red-900 border-red-200",
};

const ORDER_TONES: Record<OrderStatus, Tone> = {
  pending: "neutral",
  routed: "progress",
  partially_shipped: "progress",
  shipped: "progress",
  delivered: "good",
  needs_attention: "warn",
  cancelled: "bad",
};

const FULFILLMENT_TONES: Record<FulfillmentStatus, Tone> = {
  pending: "neutral",
  submitted: "progress",
  accepted: "progress",
  shipped: "progress",
  delivered: "good",
  failed: "bad",
  awaiting_manual: "warn",
  cancelled: "neutral",
};

function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        TONE_CLASSES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Pill tone={ORDER_TONES[status]}>{ORDER_LABELS[status]}</Pill>;
}

export function FulfillmentStatusBadge({ status }: { status: FulfillmentStatus }) {
  return <Pill tone={FULFILLMENT_TONES[status]}>{FULFILLMENT_LABELS[status]}</Pill>;
}
