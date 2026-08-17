import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { KeyRound, LogOut } from "lucide-react";
import { Overview } from "@/components/admin/Overview";
import { OrdersPanel } from "@/components/admin/OrdersPanel";
import { ProductsPanel } from "@/components/admin/ProductsPanel";
import { RoutingPanel } from "@/components/admin/RoutingPanel";
import { SuppliersPanel } from "@/components/admin/SuppliersPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminApi, ApiError, getAdminToken, setAdminToken } from "@/lib/shop-api";

/** Asks for the admin token and keeps it in localStorage once it works. */
function TokenGate({ onAuthenticated, message }: { onAuthenticated: () => void; message?: string }) {
  const [token, setToken] = useState(getAdminToken());
  const [error, setError] = useState(message);
  const [checking, setChecking] = useState(false);

  return (
    <div className="mx-auto mt-24 max-w-md rounded-lg border border-border bg-card p-6">
      <h1 className="flex items-center gap-2 font-display text-xl font-semibold">
        <KeyRound className="h-5 w-5 text-primary" />
        Operations console
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This console manages suppliers, pricing and live orders. It needs the admin token from{" "}
        <code className="rounded bg-muted px-1">ADMIN_TOKEN</code> (in development the default is{" "}
        <code className="rounded bg-muted px-1">dev-admin-token</code>).
      </p>

      <form
        className="mt-5 space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setChecking(true);
          setError(undefined);
          setAdminToken(token.trim());
          try {
            await adminApi.metrics();
            onAuthenticated();
          } catch (caught) {
            setAdminToken("");
            setError(caught instanceof ApiError ? caught.message : "Could not reach the admin API");
          } finally {
            setChecking(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="token">Admin token</Label>
          <Input
            id="token"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="off"
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={!token.trim() || checking}>
          {checking ? "Checking…" : "Unlock"}
        </Button>
      </form>

      <p className="mt-4 text-xs text-muted-foreground">
        <Link href="/shop" className="underline">
          Back to the storefront
        </Link>
      </p>
    </div>
  );
}

export default function Admin() {
  const queryClient = useQueryClient();
  const [unlocked, setUnlocked] = useState(() => getAdminToken() !== "");

  // Probes the stored token so a stale one sends us back to the gate.
  const probe = useQuery({
    queryKey: ["admin", "probe"],
    queryFn: adminApi.metrics,
    enabled: unlocked,
    retry: false,
  });

  const rejected = probe.error instanceof ApiError && [401, 503].includes(probe.error.status);

  if (!unlocked || rejected) {
    return (
      <TokenGate
        message={rejected ? (probe.error as ApiError).message : undefined}
        onAuthenticated={() => {
          setUnlocked(true);
          queryClient.invalidateQueries({ queryKey: ["admin"] });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/60">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
          <h1 className="mr-auto font-display text-lg font-semibold tracking-tight">
            Drop shipping operations
          </h1>
          <Link href="/shop" className="text-sm text-muted-foreground underline">
            Storefront
          </Link>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setAdminToken("");
              setUnlocked(false);
              queryClient.clear();
            }}
          >
            <LogOut className="mr-1.5 h-4 w-4" />
            Lock
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        <Tabs defaultValue="overview">
          <TabsList className="mb-6">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="orders">Orders</TabsTrigger>
            <TabsTrigger value="catalog">Catalog</TabsTrigger>
            <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
            <TabsTrigger value="routing">Routing</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <Overview />
          </TabsContent>
          <TabsContent value="orders">
            <OrdersPanel />
          </TabsContent>
          <TabsContent value="catalog">
            <ProductsPanel />
          </TabsContent>
          <TabsContent value="suppliers">
            <SuppliersPanel />
          </TabsContent>
          <TabsContent value="routing">
            <RoutingPanel />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
