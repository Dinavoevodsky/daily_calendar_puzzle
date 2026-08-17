import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { ArrowLeft, Clock, Truck } from "lucide-react";
import { formatMoney, FREE_SHIPPING_THRESHOLD_CENTS } from "@shared/pricing";
import { ShopLayout } from "@/components/shop/ShopLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cart } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

export default function ProductDetail() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [quantity, setQuantity] = useState(1);
  const { toast } = useToast();

  const { data: product, isLoading, error } = useQuery({
    queryKey: ["shop", "product", slug],
    queryFn: () => shopApi.getProduct(slug),
  });

  if (isLoading) {
    return (
      <ShopLayout>
        <Skeleton className="h-96 w-full rounded-lg" />
      </ShopLayout>
    );
  }

  if (error || !product) {
    return (
      <ShopLayout>
        <p className="text-muted-foreground">
          We couldn't find that board.{" "}
          <Link href="/shop" className="underline">
            Back to the shop
          </Link>
          .
        </p>
      </ShopLayout>
    );
  }

  return (
    <ShopLayout>
      <Link href="/shop" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        All products
      </Link>

      <div className="grid gap-10 md:grid-cols-2">
        <div className="aspect-[4/3] overflow-hidden rounded-lg border border-border bg-muted">
          {product.imageUrl && (
            <img src={product.imageUrl} alt={product.title} className="h-full w-full object-cover" />
          )}
        </div>

        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{product.title}</h1>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="text-2xl font-semibold">{formatMoney(product.priceCents)}</span>
            {product.compareAtPriceCents && (
              <span className="text-muted-foreground line-through">
                {formatMoney(product.compareAtPriceCents)}
              </span>
            )}
          </div>

          <p className="mt-4 text-muted-foreground">{product.description}</p>

          <dl className="mt-6 space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <dt className="sr-only">Lead time</dt>
              <dd>
                {product.inStock
                  ? `Leaves the workshop in ${product.leadTimeDays} ${
                      product.leadTimeDays === 1 ? "day" : "days"
                    }`
                  : "Currently out of stock with every supplier"}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-muted-foreground" />
              <dt className="sr-only">Shipping</dt>
              <dd>Free shipping over {formatMoney(FREE_SHIPPING_THRESHOLD_CENTS)}</dd>
            </div>
          </dl>

          <div className="mt-8 flex items-center gap-3">
            <Input
              type="number"
              min={1}
              max={Math.max(1, Math.min(99, product.availableStock))}
              value={quantity}
              onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
              className="w-20"
              aria-label="Quantity"
            />
            <Button
              disabled={!product.inStock}
              onClick={() => {
                cart.add(
                  {
                    productId: product.id,
                    slug: product.slug,
                    title: product.title,
                    priceCents: product.priceCents,
                    imageUrl: product.imageUrl,
                  },
                  quantity,
                );
                toast({ title: "Added to cart", description: `${quantity} × ${product.title}` });
              }}
            >
              Add to cart
            </Button>
          </div>

          {product.inStock && product.availableStock < 20 && (
            <p className="mt-3 text-sm text-amber-700">
              Only {product.availableStock} left across our workshops.
            </p>
          )}
        </div>
      </div>
    </ShopLayout>
  );
}
