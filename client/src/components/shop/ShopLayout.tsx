import { Link, useLocation } from "wouter";
import { PackageSearch, ShoppingCart, Sparkles } from "lucide-react";
import { cartCount, useCart } from "@/lib/cart";
import { cn } from "@/lib/utils";

/** Chrome shared by every storefront page. */
export function ShopLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const count = cartCount(useCart());

  const navLink = (href: string, label: string, icon?: React.ReactNode) => (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        location === href
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </Link>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/60 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <Link href="/shop" className="mr-auto flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span className="font-display text-lg font-semibold tracking-tight">
              Daily Puzzle Supply
            </span>
          </Link>
          {navLink("/shop", "Shop")}
          {navLink("/track", "Track order", <PackageSearch className="h-4 w-4" />)}
          <Link
            href="/cart"
            className="relative inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            <ShoppingCart className="h-4 w-4" />
            Cart
            {count > 0 && (
              <span className="ml-1 rounded-full bg-primary-foreground/20 px-1.5 text-xs">
                {count}
              </span>
            )}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 pt-4 text-xs text-muted-foreground">
        <p>
          Every board is shipped straight from the workshop that makes it. Orders are routed to the
          supplier that can deliver fastest for the price.
        </p>
        <p className="mt-2">
          <Link href="/" className="underline hover:text-foreground">
            Play the daily puzzle
          </Link>
          {" · "}
          <Link href="/admin" className="underline hover:text-foreground">
            Operations console
          </Link>
        </p>
      </footer>
    </div>
  );
}
