import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLocation } from "wouter";
import { Minus, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { formatMoney, shippingForSubtotal } from "@shared/pricing";
import { shippingAddressSchema } from "@shared/schema";
import { ShopLayout } from "@/components/shop/ShopLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cart, cartSubtotal, useCart } from "@/lib/cart";
import { ApiError, shopApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

const formSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  shippingAddress: shippingAddressSchema,
  notes: z.string().trim().max(1000).optional(),
});

type FormValues = z.input<typeof formSchema>;

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export default function Checkout() {
  const lines = useCart();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const subtotal = cartSubtotal(lines);
  const shipping = shippingForSubtotal(subtotal);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      notes: "",
      shippingAddress: {
        name: "",
        line1: "",
        line2: "",
        city: "",
        region: "",
        postalCode: "",
        country: "",
      },
    },
  });

  const checkout = useMutation({
    mutationFn: (values: FormValues) =>
      shopApi.checkout({
        ...formSchema.parse(values),
        items: lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
      }),
    onSuccess: (result) => {
      cart.clear();
      if (result.unroutable.length > 0) {
        toast({
          title: "Order placed, with a snag",
          description: `We're sourcing ${result.unroutable
            .map((line) => line.title)
            .join(", ")} by hand and will email you.`,
        });
      }
      navigate(
        `/orders/${result.order.orderNumber}?email=${encodeURIComponent(result.order.email)}`,
      );
    },
    onError: (error) => {
      const detail =
        error instanceof ApiError && Array.isArray(error.details)
          ? ` (${error.details.map((item: { title?: string }) => item.title ?? "item").join(", ")})`
          : "";
      toast({
        title: "Checkout failed",
        description: `${(error as Error).message}${detail}`,
        variant: "destructive",
      });
    },
  });

  if (lines.length === 0) {
    return (
      <ShopLayout>
        <h1 className="font-display text-2xl font-semibold">Your cart is empty</h1>
        <p className="mt-2 text-muted-foreground">
          <Link href="/shop" className="underline">
            Pick a board
          </Link>{" "}
          and it'll show up here.
        </p>
      </ShopLayout>
    );
  }

  const addressErrors = form.formState.errors.shippingAddress;

  return (
    <ShopLayout>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Checkout</h1>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_360px]">
        <form
          className="space-y-6"
          onSubmit={form.handleSubmit((values) => checkout.mutate(values))}
          noValidate
        >
          <section className="space-y-4 rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Contact</h2>
            <Field label="Email" error={form.formState.errors.email?.message}>
              <Input type="email" placeholder="you@example.com" {...form.register("email")} />
            </Field>
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Shipping address</h2>
            <Field label="Full name" error={addressErrors?.name?.message}>
              <Input {...form.register("shippingAddress.name")} />
            </Field>
            <Field label="Address" error={addressErrors?.line1?.message}>
              <Input {...form.register("shippingAddress.line1")} />
            </Field>
            <Field label="Apartment, suite (optional)" error={addressErrors?.line2?.message}>
              <Input {...form.register("shippingAddress.line2")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" error={addressErrors?.city?.message}>
                <Input {...form.register("shippingAddress.city")} />
              </Field>
              <Field label="State / region (optional)" error={addressErrors?.region?.message}>
                <Input {...form.register("shippingAddress.region")} />
              </Field>
              <Field label="Postal code" error={addressErrors?.postalCode?.message}>
                <Input {...form.register("shippingAddress.postalCode")} />
              </Field>
              <Field label="Country code" error={addressErrors?.country?.message}>
                <Input placeholder="US" maxLength={2} {...form.register("shippingAddress.country")} />
              </Field>
            </div>
            <Field label="Delivery notes (optional)" error={form.formState.errors.notes?.message}>
              <Textarea rows={3} {...form.register("notes")} />
            </Field>
          </section>

          <Button type="submit" size="lg" disabled={checkout.isPending}>
            {checkout.isPending ? "Placing order…" : `Place order · ${formatMoney(subtotal + shipping)}`}
          </Button>
          <p className="text-xs text-muted-foreground">
            This demo does not take payment. Placing an order routes it to a supplier immediately.
          </p>
        </form>

        <aside className="h-fit space-y-4 rounded-lg border border-border bg-card p-5">
          <h2 className="font-display text-lg font-semibold">Your cart</h2>

          <ul className="space-y-4">
            {lines.map((line) => (
              <li key={line.productId} className="flex gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-muted">
                  {line.imageUrl && (
                    <img src={line.imageUrl} alt={line.title} className="h-full w-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{line.title}</p>
                  <p className="text-sm text-muted-foreground">{formatMoney(line.priceCents)}</p>
                  <div className="mt-1 flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      aria-label={`Remove one ${line.title}`}
                      onClick={() => cart.setQuantity(line.productId, line.quantity - 1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-8 text-center text-sm">{line.quantity}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      aria-label={`Add one ${line.title}`}
                      onClick={() => cart.setQuantity(line.productId, line.quantity + 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="ml-auto h-7 w-7"
                      aria-label={`Remove ${line.title}`}
                      onClick={() => cart.remove(line.productId)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <span className="text-sm font-medium">
                  {formatMoney(line.priceCents * line.quantity)}
                </span>
              </li>
            ))}
          </ul>

          <dl className="space-y-1 border-t border-border pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd>{formatMoney(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Shipping</dt>
              <dd>{shipping === 0 ? "Free" : formatMoney(shipping)}</dd>
            </div>
            <div className="flex justify-between pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatMoney(subtotal + shipping)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </ShopLayout>
  );
}
