import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useSearch } from "wouter";
import { ExternalLink, Package } from "lucide-react";
import { formatMoney } from "@shared/pricing";
import { FulfillmentStatusBadge, OrderStatusBadge } from "@/components/StatusBadge";
import { ShopLayout } from "@/components/shop/ShopLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shopApi } from "@/lib/shop-api";

/**
 * Order tracking. Reached either from a link after checkout
 * (/orders/:orderNumber?email=…) or from the "Track order" form (/track).
 */
export default function OrderTracking() {
  const { orderNumber: routeOrderNumber } = useParams<{ orderNumber?: string }>();
  const emailFromLink = new URLSearchParams(useSearch()).get("email") ?? "";

  const [orderNumber, setOrderNumber] = useState(routeOrderNumber ?? "");
  const [email, setEmail] = useState(emailFromLink);
  const [lookup, setLookup] = useState(() =>
    routeOrderNumber && emailFromLink
      ? { orderNumber: routeOrderNumber, email: emailFromLink }
      : null,
  );

  const { data: order, isLoading, error } = useQuery({
    queryKey: ["shop", "order", lookup?.orderNumber, lookup?.email],
    queryFn: () => shopApi.trackOrder(lookup!.orderNumber, lookup!.email),
    enabled: lookup !== null,
    // Shipments move on the supplier's clock, so keep the page fresh.
    refetchInterval: 15_000,
  });

  return (
    <ShopLayout>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Track your order</h1>

      <form
        className="mt-6 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-5"
        onSubmit={(event) => {
          event.preventDefault();
          setLookup({ orderNumber: orderNumber.trim(), email: email.trim() });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="orderNumber">Order number</Label>
          <Input
            id="orderNumber"
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            placeholder="DS-260817-A1B2C3"
            className="w-56"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="w-64"
          />
        </div>
        <Button type="submit" disabled={!orderNumber.trim() || !email.trim()}>
          Find order
        </Button>
      </form>

      {isLoading && lookup && <p className="mt-6 text-muted-foreground">Looking that up…</p>}

      {error && (
        <p className="mt-6 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {(error as Error).message}
        </p>
      )}

      {order && (
        <div className="mt-8 space-y-6">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-5">
            <div className="mr-auto">
              <p className="font-display text-lg font-semibold">{order.orderNumber}</p>
              <p className="text-sm text-muted-foreground">
                Placed {new Date(order.placedAt).toLocaleDateString()} · {formatMoney(order.totalCents)}
              </p>
            </div>
            <OrderStatusBadge status={order.status} />
          </div>

          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Shipments</h2>
            {order.shipments.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                We're still assigning this order to a workshop.
              </p>
            ) : (
              <ul className="mt-4 space-y-4">
                {order.shipments.map((shipment) => (
                  <li key={shipment.id} className="rounded-md border border-border p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Package className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{shipment.supplierName}</span>
                      <FulfillmentStatusBadge status={shipment.status} />
                      {shipment.trackingNumber && (
                        <a
                          href={shipment.trackingUrl ?? "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-auto inline-flex items-center gap-1 text-sm underline"
                        >
                          {shipment.carrier} {shipment.trackingNumber}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <ul className="mt-2 text-sm text-muted-foreground">
                      {shipment.items.map((item, index) => (
                        <li key={index}>
                          {item.quantity} × {item.title}
                        </li>
                      ))}
                    </ul>
                    {shipment.deliveredAt ? (
                      <p className="mt-2 text-sm text-emerald-700">
                        Delivered {new Date(shipment.deliveredAt).toLocaleString()}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">
                        Estimated {shipment.etaDays} days from dispatch
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Order summary</h2>
            <ul className="mt-4 space-y-2 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex justify-between">
                  <span>
                    {item.quantity} × {item.title}
                  </span>
                  <span>{formatMoney(item.totalCents)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-1 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatMoney(order.subtotalCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd>{order.shippingCents === 0 ? "Free" : formatMoney(order.shippingCents)}</dd>
              </div>
              <div className="flex justify-between pt-1 font-semibold">
                <dt>Total</dt>
                <dd>{formatMoney(order.totalCents)}</dd>
              </div>
            </dl>
            <address className="mt-4 border-t border-border pt-4 text-sm not-italic text-muted-foreground">
              {order.shippingAddress.name}
              <br />
              {order.shippingAddress.line1}
              {order.shippingAddress.line2 && (
                <>
                  <br />
                  {order.shippingAddress.line2}
                </>
              )}
              <br />
              {order.shippingAddress.city}
              {order.shippingAddress.region ? `, ${order.shippingAddress.region}` : ""}{" "}
              {order.shippingAddress.postalCode}
              <br />
              {order.shippingAddress.country}
            </address>
          </section>
        </div>
      )}
    </ShopLayout>
  );
}
