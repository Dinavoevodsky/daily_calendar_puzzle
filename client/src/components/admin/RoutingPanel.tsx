import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import type { RoutingPreview } from "@shared/api";
import { formatMoney } from "@shared/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adminApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

const STRATEGIES = [
  { value: "balanced", label: "Balanced (cost, speed, reliability)" },
  { value: "cheapest", label: "Cheapest landed cost" },
  { value: "fastest", label: "Fastest delivery" },
];

/**
 * Dry-run the router. Nothing is bought — it answers "if this order came in
 * right now, who would we send it to, and why not the others?"
 */
export function RoutingPanel() {
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [country, setCountry] = useState("US");
  const [strategy, setStrategy] = useState("balanced");
  const [preview, setPreview] = useState<RoutingPreview | null>(null);
  const { toast } = useToast();

  const { data: products } = useQuery({
    queryKey: ["admin", "products"],
    queryFn: adminApi.listProducts,
  });

  const run = useMutation({
    mutationFn: () =>
      adminApi.previewRouting({
        items: [{ productId, quantity: Number.parseInt(quantity, 10) || 1 }],
        destinationCountry: country.trim().toUpperCase(),
        strategy,
      }),
    onSuccess: setPreview,
    onError: (error) =>
      toast({ title: "Preview failed", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <div className="space-y-4">
      <h2 className="font-display text-xl font-semibold">Routing simulator</h2>
      <p className="text-sm text-muted-foreground">
        Check where an order would go before a customer places it — useful when a supplier changes
        price or a region goes out of stock.
      </p>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
        <div className="space-y-1.5">
          <Label>Product</Label>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Choose a product" />
            </SelectTrigger>
            <SelectContent>
              {products?.map((product) => (
                <SelectItem key={product.id} value={product.id}>
                  {product.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Quantity</Label>
          <Input
            className="w-20"
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Destination</Label>
          <Input
            className="w-20"
            maxLength={2}
            value={country}
            onChange={(event) => setCountry(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Strategy</Label>
          <Select value={strategy} onValueChange={setStrategy}>
            <SelectTrigger className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STRATEGIES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button disabled={!productId || run.isPending} onClick={() => run.mutate()}>
          Preview routing
        </Button>
      </div>

      {preview?.lines.map((line) => (
        <div key={line.productId} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-semibold">
              {line.quantity} × {line.title}
            </h3>
            {line.chosenSupplier ? (
              <span className="text-sm text-muted-foreground">
                → <span className="font-medium text-foreground">{line.chosenSupplier}</span>
              </span>
            ) : (
              <span className="text-sm text-amber-700">{line.unroutableReason}</span>
            )}
          </div>

          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="pb-1">Supplier</th>
                <th className="pb-1 text-right">Landed cost</th>
                <th className="pb-1 text-right">Lead time</th>
                <th className="pb-1">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {line.candidates.map((candidate) => (
                <tr key={candidate.supplierName} className="border-t border-border">
                  <td className="py-2">{candidate.supplierName}</td>
                  <td className="py-2 text-right">{formatMoney(candidate.landedCostCents)}</td>
                  <td className="py-2 text-right">{candidate.leadTimeDays}d</td>
                  <td className="py-2">
                    {candidate.chosen ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <Check className="h-3.5 w-3.5" />
                        Chosen
                      </span>
                    ) : candidate.eligible ? (
                      <span className="text-muted-foreground">Eligible, not best</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <X className="h-3.5 w-3.5" />
                        {candidate.rejectedReason}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
