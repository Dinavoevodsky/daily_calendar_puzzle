import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, PlayCircle } from "lucide-react";
import type { AdminMetrics } from "@shared/api";
import { formatBps, formatMoney } from "@shared/pricing";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { adminApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

/**
 * Revenue and supplier cost are the same unit and the same question ("what did
 * this fortnight cost us to earn"), so they share one axis in one chart.
 * Palette: categorical slots 1 and 2, validated for CVD separation.
 */
const SERIES = {
  revenue: { color: "#2a78d6", label: "Revenue" },
  cost: { color: "#eb6834", label: "Supplier cost" },
};

function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "warn";
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={`mt-1 font-display text-2xl font-semibold ${
          tone === "warn" ? "text-amber-700" : ""
        }`}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
      <p className="mb-1 font-medium text-foreground">{label}</p>
      {payload.map((entry) => {
        const series = entry.dataKey === "revenueCents" ? SERIES.revenue : SERIES.cost;
        return (
          <p key={String(entry.dataKey)} className="flex items-center gap-2 text-muted-foreground">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: series.color }}
            />
            {series.label}
            <span className="ml-auto font-medium text-foreground">
              {formatMoney(entry.value ?? 0)}
            </span>
          </p>
        );
      })}
    </div>
  );
}

function RevenueChart({ metrics }: { metrics: AdminMetrics }) {
  const data = metrics.revenueByDay.map((day) => ({
    ...day,
    // Show "Aug 17" rather than an ISO string on the axis.
    label: new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
  }));

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 className="font-display text-lg font-semibold">Revenue vs supplier cost</h3>
        <p className="text-sm text-muted-foreground">Last 14 days</p>
        <div className="ml-auto flex items-center gap-4 text-xs">
          {Object.values(SERIES).map((series) => (
            <span key={series.label} className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: series.color }}
              />
              {series.label}
            </span>
          ))}
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
            <defs>
              <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES.revenue.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={SERIES.revenue.color} stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="costFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES.cost.color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={SERIES.cost.color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
              minTickGap={16}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={64}
              tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
              tickFormatter={(value: number) => formatMoney(value).replace(/\.00$/, "")}
            />
            <Tooltip
              content={<ChartTooltip />}
              cursor={{ stroke: "var(--color-muted-foreground)", strokeWidth: 1 }}
            />
            <Area
              type="monotone"
              dataKey="revenueCents"
              stroke={SERIES.revenue.color}
              strokeWidth={2}
              fill="url(#revenueFill)"
            />
            <Area
              type="monotone"
              dataKey="costCents"
              stroke={SERIES.cost.color}
              strokeWidth={2}
              fill="url(#costFill)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function Overview() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: metrics, isLoading } = useQuery({
    queryKey: ["admin", "metrics"],
    queryFn: adminApi.metrics,
    refetchInterval: 20_000,
  });

  const runWorker = useMutation({
    mutationFn: adminApi.runWorker,
    onSuccess: (result) => {
      toast({
        title: "Fulfillment worker ran",
        description: `${result.submitted} submitted · ${result.statusUpdates} tracking updates · ${result.failed} failed`,
      });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) =>
      toast({ title: "Worker failed", description: (error as Error).message, variant: "destructive" }),
  });

  if (isLoading || !metrics) {
    return <Skeleton className="h-96 w-full rounded-lg" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-display text-xl font-semibold">Overview</h2>
        <Button size="sm" variant="outline" onClick={() => runWorker.mutate()} disabled={runWorker.isPending}>
          <PlayCircle className="mr-1.5 h-4 w-4" />
          Run fulfillment worker
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Revenue"
          value={formatMoney(metrics.revenueCents)}
          hint={`${metrics.orderCount} orders`}
        />
        <StatTile
          label="Supplier cost"
          value={formatMoney(metrics.supplierCostCents)}
          hint="Goods, shipping and handling"
        />
        <StatTile
          label="Profit"
          value={formatMoney(metrics.profitCents)}
          hint={`${formatBps(metrics.marginBps)} margin`}
        />
        <StatTile
          label="Needs attention"
          value={String(metrics.needsAttentionCount)}
          hint="Orders a human must look at"
          tone={metrics.needsAttentionCount > 0 ? "warn" : "default"}
        />
      </div>

      <RevenueChart metrics={metrics} />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-5">
          <h3 className="font-display text-lg font-semibold">Supplier performance</h3>
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="pb-2">Supplier</th>
                <th className="pb-2 text-right">Shipments</th>
                <th className="pb-2 text-right">Delivered</th>
                <th className="pb-2 text-right">Failed</th>
                <th className="pb-2 text-right">Spend</th>
              </tr>
            </thead>
            <tbody>
              {metrics.supplierPerformance.map((supplier) => (
                <tr key={supplier.supplierId} className="border-t border-border">
                  <td className="py-2">{supplier.name}</td>
                  <td className="py-2 text-right">{supplier.fulfillments}</td>
                  <td className="py-2 text-right">{supplier.delivered}</td>
                  <td className="py-2 text-right">
                    {supplier.failed > 0 ? (
                      <span className="text-amber-700">{supplier.failed}</span>
                    ) : (
                      0
                    )}
                  </td>
                  <td className="py-2 text-right">{formatMoney(supplier.costCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-6">
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="font-display text-lg font-semibold">Best sellers</h3>
            {metrics.topProducts.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No sales yet.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {metrics.topProducts.map((product) => (
                  <li key={product.productId} className="flex justify-between gap-4">
                    <span className="truncate">{product.title}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {product.units} units · {formatMoney(product.revenueCents)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {metrics.outOfStockProducts.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-5">
              <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4" />
                Out of stock everywhere
              </h3>
              <ul className="mt-2 space-y-1 text-sm text-amber-900">
                {metrics.outOfStockProducts.map((product) => (
                  <li key={product.id}>
                    {product.title} <span className="text-amber-700">({product.sku})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
