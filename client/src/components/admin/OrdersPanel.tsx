import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCcw, Truck, XCircle } from "lucide-react";
import type { AdminFulfillmentView } from "@shared/api";
import { formatMoney } from "@shared/pricing";
import { FulfillmentStatusBadge, OrderStatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { adminApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

/** Manual tracking entry, shown for shipments parked on a manual supplier. */
function TrackingForm({ fulfillmentId, onDone }: { fulfillmentId: string; onDone: () => void }) {
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const { toast } = useToast();

  const record = useMutation({
    mutationFn: () => adminApi.recordTracking(fulfillmentId, { carrier, trackingNumber }),
    onSuccess: () => {
      toast({ title: "Tracking recorded" });
      onDone();
    },
    onError: (error) =>
      toast({ title: "Could not record tracking", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        record.mutate();
      }}
    >
      <Input
        placeholder="Carrier"
        value={carrier}
        onChange={(event) => setCarrier(event.target.value)}
        className="w-36"
      />
      <Input
        placeholder="Tracking number"
        value={trackingNumber}
        onChange={(event) => setTrackingNumber(event.target.value)}
        className="w-52"
      />
      <Button type="submit" size="sm" disabled={!carrier || !trackingNumber || record.isPending}>
        <Truck className="mr-1.5 h-3.5 w-3.5" />
        Mark shipped
      </Button>
    </form>
  );
}

function FulfillmentCard({
  fulfillment,
  onChanged,
}: {
  fulfillment: AdminFulfillmentView;
  onChanged: () => void;
}) {
  const { toast } = useToast();

  const act = (action: "retry" | "cancel") =>
    action === "retry"
      ? adminApi.retryFulfillment(fulfillment.id)
      : adminApi.cancelFulfillment(fulfillment.id, "Cancelled by operator");

  const mutation = useMutation({
    mutationFn: act,
    onSuccess: () => {
      toast({ title: "Shipment updated" });
      onChanged();
    },
    onError: (error) =>
      toast({ title: "Action failed", description: (error as Error).message, variant: "destructive" }),
  });

  const canRetry = fulfillment.status === "failed" || fulfillment.status === "awaiting_manual";
  const canCancel = !["shipped", "delivered", "cancelled"].includes(fulfillment.status);

  return (
    <li className="rounded-md border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{fulfillment.supplierName}</span>
        <FulfillmentStatusBadge status={fulfillment.status} />
        {fulfillment.supplierOrderRef && (
          <span className="text-xs text-muted-foreground">PO {fulfillment.supplierOrderRef}</span>
        )}
        <span className="ml-auto text-sm text-muted-foreground">
          cost {formatMoney(fulfillment.totalCostCents)}
        </span>
      </div>

      <ul className="mt-2 text-sm text-muted-foreground">
        {fulfillment.items.map((item) => (
          <li key={item.orderItemId}>
            {item.quantity} × {item.title}{" "}
            <span className="text-xs">
              ({item.supplierSku} @ {formatMoney(item.unitCostCents)})
            </span>
          </li>
        ))}
      </ul>

      {fulfillment.trackingNumber && (
        <p className="mt-2 text-sm">
          {fulfillment.carrier}{" "}
          <a
            href={fulfillment.trackingUrl ?? "#"}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {fulfillment.trackingNumber}
          </a>
        </p>
      )}

      {fulfillment.lastError && (
        <p className="mt-2 text-sm text-amber-700">
          {fulfillment.lastError}
          {fulfillment.attemptCount > 0 && ` · ${fulfillment.attemptCount} attempts`}
        </p>
      )}

      {(canRetry || canCancel) && (
        <div className="mt-3 flex gap-2">
          {canRetry && (
            <Button
              size="sm"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("retry")}
            >
              <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
              Retry
            </Button>
          )}
          {canCancel && (
            <Button
              size="sm"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("cancel")}
            >
              <XCircle className="mr-1.5 h-3.5 w-3.5" />
              Cancel shipment
            </Button>
          )}
        </div>
      )}

      {fulfillment.status === "awaiting_manual" && (
        <TrackingForm fulfillmentId={fulfillment.id} onDone={onChanged} />
      )}
    </li>
  );
}

function OrderDetail({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "order", orderId],
    queryFn: () => adminApi.getOrder(orderId),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });

  const reroute = useMutation({
    mutationFn: () => adminApi.rerouteOrder(orderId, "balanced"),
    onSuccess: (result) => {
      toast({
        title: "Order rerouted",
        description:
          result.unroutable.length > 0
            ? `Still unrouted: ${result.unroutable.map((line) => line.title).join(", ")}`
            : "Every line found a supplier",
      });
      refresh();
    },
    onError: (error) =>
      toast({ title: "Reroute failed", description: (error as Error).message, variant: "destructive" }),
  });

  const cancel = useMutation({
    mutationFn: () => adminApi.cancelOrder(orderId, "Cancelled by operator"),
    onSuccess: () => {
      toast({ title: "Order cancelled" });
      refresh();
      onClose();
    },
    onError: (error) =>
      toast({ title: "Cancel failed", description: (error as Error).message, variant: "destructive" }),
  });

  if (isLoading || !data) return <Skeleton className="h-72 w-full" />;

  const { order, events } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <OrderStatusBadge status={order.status} />
        <span className="text-sm text-muted-foreground">{order.email}</span>
        <div className="ml-auto text-right text-sm">
          <p>
            {formatMoney(order.totalCents)} revenue · {formatMoney(order.supplierCostCents)} cost
          </p>
          <p className="text-muted-foreground">
            {formatMoney(order.profitCents)} profit ({(order.marginBps / 100).toFixed(1)}%)
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => reroute.mutate()} disabled={reroute.isPending}>
          Reroute to best supplier
        </Button>
        {order.status !== "cancelled" && (
          <Button size="sm" variant="ghost" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
            Cancel order
          </Button>
        )}
      </div>

      <section>
        <h4 className="font-display text-base font-semibold">Shipments</h4>
        {order.fulfillments.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing routed yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {order.fulfillments.map((fulfillment) => (
              <FulfillmentCard
                key={fulfillment.id}
                fulfillment={fulfillment}
                onChanged={refresh}
              />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h4 className="font-display text-base font-semibold">Items</h4>
        <ul className="mt-2 space-y-1 text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between">
              <span>
                {item.quantity} × {item.title} <span className="text-muted-foreground">({item.sku})</span>
              </span>
              <span>{formatMoney(item.totalCents)}</span>
            </li>
          ))}
        </ul>
        <address className="mt-3 text-sm not-italic text-muted-foreground">
          {order.shippingAddress.name}, {order.shippingAddress.line1}, {order.shippingAddress.city}{" "}
          {order.shippingAddress.postalCode}, {order.shippingAddress.country}
        </address>
      </section>

      <section>
        <h4 className="font-display text-base font-semibold">Timeline</h4>
        <ol className="mt-2 space-y-1.5 text-sm">
          {events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <span className="w-36 shrink-0 text-xs text-muted-foreground">
                {new Date(event.createdAt).toLocaleString()}
              </span>
              <span>{event.message}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function OrdersPanel() {
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const { data: orders, isLoading } = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: adminApi.listOrders,
    refetchInterval: 20_000,
  });

  if (isLoading) return <Skeleton className="h-96 w-full rounded-lg" />;

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold">Orders</h2>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr className="border-b border-border">
              <th className="p-3">Order</th>
              <th className="p-3">Status</th>
              <th className="p-3">Customer</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3 text-right">Cost</th>
              <th className="p-3 text-right">Profit</th>
              <th className="p-3 text-right">Parcels</th>
              <th className="p-3">Placed</th>
            </tr>
          </thead>
          <tbody>
            {orders?.map((order) => (
              <tr
                key={order.id}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-accent/40"
                onClick={() => setOpenOrderId(order.id)}
              >
                <td className="p-3 font-medium">{order.orderNumber}</td>
                <td className="p-3">
                  <OrderStatusBadge status={order.status} />
                </td>
                <td className="p-3 text-muted-foreground">
                  {order.email}
                  <span className="ml-1 text-xs">({order.destinationCountry})</span>
                </td>
                <td className="p-3 text-right">{formatMoney(order.totalCents)}</td>
                <td className="p-3 text-right text-muted-foreground">
                  {formatMoney(order.supplierCostCents)}
                </td>
                <td className="p-3 text-right">{formatMoney(order.profitCents)}</td>
                <td className="p-3 text-right">{order.shipmentCount}</td>
                <td className="p-3 text-muted-foreground">
                  {new Date(order.placedAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {orders?.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">
            No orders yet. Place one from the storefront to watch it route.
          </p>
        )}
      </div>

      <Dialog open={openOrderId !== null} onOpenChange={(open) => !open && setOpenOrderId(null)}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Order detail</DialogTitle>
            <DialogDescription>
              Routing decisions, supplier shipments and the full audit trail.
            </DialogDescription>
          </DialogHeader>
          {openOrderId && (
            <OrderDetail orderId={openOrderId} onClose={() => setOpenOrderId(null)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
