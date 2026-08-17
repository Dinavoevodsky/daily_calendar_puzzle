import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Clock, PackageX } from "lucide-react";
import type { StorefrontProduct } from "@shared/api";
import { formatMoney } from "@shared/pricing";
import { ShopLayout } from "@/components/shop/ShopLayout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cart } from "@/lib/cart";
import { shopApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

function ProductCard({ product }: { product: StorefrontProduct }) {
  const { toast } = useToast();

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
      <Link href={`/shop/${product.slug}`} className="block aspect-[4/3] overflow-hidden bg-muted">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.title}
            className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            No image
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link href={`/shop/${product.slug}`}>
          <h3 className="font-display text-base font-semibold leading-tight hover:underline">
            {product.title}
          </h3>
        </Link>
        <p className="line-clamp-2 text-sm text-muted-foreground">{product.description}</p>

        <div className="mt-auto flex items-end justify-between pt-2">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-semibold">{formatMoney(product.priceCents)}</span>
              {product.compareAtPriceCents && (
                <span className="text-sm text-muted-foreground line-through">
                  {formatMoney(product.compareAtPriceCents)}
                </span>
              )}
            </div>
            {product.inStock ? (
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                Ships in {product.leadTimeDays} {product.leadTimeDays === 1 ? "day" : "days"}
              </p>
            ) : (
              <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                <PackageX className="h-3 w-3" />
                Out of stock
              </p>
            )}
          </div>

          <Button
            size="sm"
            disabled={!product.inStock}
            onClick={() => {
              cart.add({
                productId: product.id,
                slug: product.slug,
                title: product.title,
                priceCents: product.priceCents,
                imageUrl: product.imageUrl,
              });
              toast({ title: "Added to cart", description: product.title });
            }}
          >
            Add to cart
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function Shop() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["shop", "products"],
    queryFn: shopApi.listProducts,
  });

  return (
    <ShopLayout>
      <section className="mb-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Boards for the daily puzzle
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Solve today's date in wood, bamboo or acrylic. Each order goes to whichever workshop can
          get it to you fastest — nothing sits in our warehouse, because we don't have one.
        </p>
      </section>

      {error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
          Could not load the catalog: {(error as Error).message}
        </p>
      )}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading &&
          Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-80 w-full rounded-lg" />
          ))}
        {data?.map((product) => <ProductCard key={product.id} product={product} />)}
      </div>

      {data?.length === 0 && (
        <p className="text-muted-foreground">
          No products are published yet. Add some in the operations console.
        </p>
      )}
    </ShopLayout>
  );
}
