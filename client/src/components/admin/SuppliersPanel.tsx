import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import type { SupplierView } from "@shared/api";
import type { SupplierAdapterKey } from "@shared/schema";
import { formatMoney } from "@shared/pricing";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { adminApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

const ADAPTER_LABELS: Record<SupplierAdapterKey, string> = {
  mock: "Simulated API",
  "flaky-mock": "Simulated API (unreliable)",
  manual: "Manual (no API)",
};

function NewSupplierDialog() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    adapter: "mock" as SupplierAdapterKey,
    handlingFee: "0",
    leadTime: "5",
    shipsTo: "",
    contactEmail: "",
  });
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const create = useMutation({
    mutationFn: () =>
      adminApi.createSupplier({
        name: form.name.trim(),
        code: form.code.trim(),
        adapter: form.adapter,
        status: "active",
        handlingFeeCents: Math.round(Number.parseFloat(form.handlingFee || "0") * 100),
        defaultLeadTimeDays: Number.parseInt(form.leadTime, 10) || 5,
        // Blank means "ships anywhere"; otherwise a comma-separated allow-list.
        shipsToCountries: form.shipsTo
          .split(",")
          .map((code) => code.trim().toUpperCase())
          .filter(Boolean),
        reliability: 10_000,
        contactEmail: form.contactEmail.trim() || undefined,
      }),
    onSuccess: () => {
      toast({ title: "Supplier added" });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      setOpen(false);
    },
    onError: (error) =>
      toast({ title: "Could not add supplier", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          New supplier
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New supplier</DialogTitle>
          <DialogDescription>
            Suppliers with no API are handled manually: their shipments wait for an operator to
            record tracking.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    name: event.target.value,
                    code:
                      current.code ||
                      event.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/(^-|-$)/g, ""),
                  }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Code</Label>
              <Input
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Integration</Label>
            <Select
              value={form.adapter}
              onValueChange={(adapter) =>
                setForm({ ...form, adapter: adapter as SupplierAdapterKey })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(ADAPTER_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Handling fee</Label>
              <Input
                type="number"
                step="0.01"
                value={form.handlingFee}
                onChange={(event) => setForm({ ...form, handlingFee: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Lead time (days)</Label>
              <Input
                type="number"
                value={form.leadTime}
                onChange={(event) => setForm({ ...form, leadTime: event.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Ships to (blank = worldwide)</Label>
            <Input
              placeholder="US, CA, GB"
              value={form.shipsTo}
              onChange={(event) => setForm({ ...form, shipsTo: event.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Contact email (optional)</Label>
            <Input
              type="email"
              value={form.contactEmail}
              onChange={(event) => setForm({ ...form, contactEmail: event.target.value })}
            />
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => create.mutate()} disabled={!form.name || !form.code || create.isPending}>
            Add supplier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupplierRow({ supplier }: { supplier: SupplierView }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const update = useMutation({
    mutationFn: (patch: Parameters<typeof adminApi.updateSupplier>[1]) =>
      adminApi.updateSupplier(supplier.id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) =>
      toast({ title: "Update failed", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <tr className="border-b border-border last:border-0">
      <td className="p-3">
        <div className="font-medium">{supplier.name}</div>
        <div className="text-xs text-muted-foreground">{supplier.code}</div>
      </td>
      <td className="p-3 text-muted-foreground">{ADAPTER_LABELS[supplier.adapter]}</td>
      <td className="p-3 text-muted-foreground">
        {supplier.shipsToCountries.length === 0
          ? "Worldwide"
          : supplier.shipsToCountries.join(", ")}
      </td>
      <td className="p-3 text-right">{supplier.defaultLeadTimeDays}d</td>
      <td className="p-3 text-right">{formatMoney(supplier.handlingFeeCents)}</td>
      <td className="p-3 text-right">{supplier.offerCount}</td>
      <td className="p-3 text-right">{supplier.totalStock}</td>
      <td className="p-3 text-right">{supplier.openFulfillments}</td>
      <td className="p-3 text-right">
        <Button
          size="sm"
          variant={supplier.status === "active" ? "ghost" : "outline"}
          disabled={update.isPending}
          onClick={() =>
            update.mutate({ status: supplier.status === "active" ? "paused" : "active" })
          }
        >
          {supplier.status === "active" ? "Pause" : "Resume"}
        </Button>
      </td>
    </tr>
  );
}

export function SuppliersPanel() {
  const { data: suppliers, isLoading } = useQuery({
    queryKey: ["admin", "suppliers"],
    queryFn: adminApi.listSuppliers,
  });

  if (isLoading || !suppliers) return <Skeleton className="h-72 w-full rounded-lg" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="mr-auto font-display text-xl font-semibold">Suppliers</h2>
        <NewSupplierDialog />
      </div>

      <p className="text-sm text-muted-foreground">
        Paused suppliers keep their offers but are skipped by the router, so you can take one
        offline without losing its pricing.
      </p>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr className="border-b border-border">
              <th className="p-3">Supplier</th>
              <th className="p-3">Integration</th>
              <th className="p-3">Ships to</th>
              <th className="p-3 text-right">Lead</th>
              <th className="p-3 text-right">Handling</th>
              <th className="p-3 text-right">Offers</th>
              <th className="p-3 text-right">Stock</th>
              <th className="p-3 text-right">Open</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {suppliers.map((supplier) => (
              <SupplierRow key={supplier.id} supplier={supplier} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
