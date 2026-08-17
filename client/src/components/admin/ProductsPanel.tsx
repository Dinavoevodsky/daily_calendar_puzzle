import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Plus, Wand2 } from "lucide-react";
import type { AdminOfferView, AdminProductView, SupplierView } from "@shared/api";
import { formatBps, formatMoney } from "@shared/pricing";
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
import { Textarea } from "@/components/ui/textarea";
import { adminApi } from "@/lib/shop-api";
import { useToast } from "@/hooks/use-toast";

/** Prices are entered in currency units and stored as cents. */
function toCents(value: string): number {
  return Math.round(Number.parseFloat(value || "0") * 100);
}

function fromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function NewProductDialog() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    sku: "",
    slug: "",
    description: "",
    price: "",
    imageUrl: "",
  });
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const create = useMutation({
    mutationFn: () =>
      adminApi.createProduct({
        title: form.title.trim(),
        sku: form.sku.trim(),
        slug: form.slug.trim(),
        description: form.description.trim(),
        priceCents: toCents(form.price),
        imageUrl: form.imageUrl.trim() || undefined,
        category: "general",
        weightGrams: 0,
        status: "draft",
      }),
    onSuccess: () => {
      toast({ title: "Product created", description: "It stays a draft until you publish it." });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      setOpen(false);
      setForm({ title: "", sku: "", slug: "", description: "", price: "", imageUrl: "" });
    },
    onError: (error) =>
      toast({ title: "Could not create product", description: (error as Error).message, variant: "destructive" }),
  });

  const slugify = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-1.5 h-4 w-4" />
          New product
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New product</DialogTitle>
          <DialogDescription>
            Add the listing first, then attach at least one supplier offer so it can be sold.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input
              value={form.title}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  title: event.target.value,
                  slug: current.slug || slugify(event.target.value),
                }))
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>SKU</Label>
              <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Slug</Label>
              <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Retail price</Label>
            <Input
              type="number"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Image URL (optional)</Label>
            <Input
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>
            Create product
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OfferRow({ offer }: { offer: AdminOfferView }) {
  const [draft, setDraft] = useState({
    unitCost: fromCents(offer.unitCostCents),
    shipping: fromCents(offer.shippingCostCents),
    stock: String(offer.stockQty),
    leadTime: String(offer.leadTimeDays),
  });
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const save = useMutation({
    mutationFn: (patch: Parameters<typeof adminApi.updateOffer>[1]) =>
      adminApi.updateOffer(offer.id, patch),
    onSuccess: () => {
      toast({ title: "Offer updated" });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) =>
      toast({ title: "Update failed", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <tr className="border-t border-border text-sm">
      <td className="py-2 pr-3">
        {offer.supplierName}
        {offer.supplierStatus === "paused" && (
          <span className="ml-2 text-xs text-amber-700">paused</span>
        )}
        <div className="text-xs text-muted-foreground">{offer.supplierSku}</div>
      </td>
      <td className="py-2 pr-2">
        <Input
          className="h-8 w-24"
          type="number"
          step="0.01"
          value={draft.unitCost}
          onChange={(event) => setDraft({ ...draft, unitCost: event.target.value })}
        />
      </td>
      <td className="py-2 pr-2">
        <Input
          className="h-8 w-24"
          type="number"
          step="0.01"
          value={draft.shipping}
          onChange={(event) => setDraft({ ...draft, shipping: event.target.value })}
        />
      </td>
      <td className="py-2 pr-2">
        <Input
          className="h-8 w-20"
          type="number"
          value={draft.stock}
          onChange={(event) => setDraft({ ...draft, stock: event.target.value })}
        />
      </td>
      <td className="py-2 pr-2">
        <Input
          className="h-8 w-16"
          type="number"
          value={draft.leadTime}
          onChange={(event) => setDraft({ ...draft, leadTime: event.target.value })}
        />
      </td>
      <td className="py-2 pr-2 text-right">
        <Button
          size="sm"
          variant="outline"
          disabled={save.isPending}
          onClick={() =>
            save.mutate({
              unitCostCents: toCents(draft.unitCost),
              shippingCostCents: toCents(draft.shipping),
              stockQty: Number.parseInt(draft.stock, 10) || 0,
              leadTimeDays: Number.parseInt(draft.leadTime, 10) || 0,
            })
          }
        >
          Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => save.mutate({ active: !offer.active })}
        >
          {offer.active ? "Disable" : "Enable"}
        </Button>
      </td>
    </tr>
  );
}

function AddOfferForm({
  productId,
  suppliers,
}: {
  productId: string;
  suppliers: SupplierView[];
}) {
  const [supplierId, setSupplierId] = useState("");
  const [supplierSku, setSupplierSku] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [stock, setStock] = useState("0");
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const create = useMutation({
    mutationFn: () =>
      adminApi.createOffer({
        productId,
        supplierId,
        supplierSku: supplierSku.trim(),
        unitCostCents: toCents(unitCost),
        shippingCostCents: 0,
        stockQty: Number.parseInt(stock, 10) || 0,
        leadTimeDays:
          suppliers.find((supplier) => supplier.id === supplierId)?.defaultLeadTimeDays ?? 5,
        active: true,
      }),
    onSuccess: () => {
      toast({ title: "Offer added" });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      setSupplierSku("");
      setUnitCost("");
      setStock("0");
    },
    onError: (error) =>
      toast({ title: "Could not add offer", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
      <div className="space-y-1">
        <Label className="text-xs">Supplier</Label>
        <Select value={supplierId} onValueChange={setSupplierId}>
          <SelectTrigger className="h-8 w-56">
            <SelectValue placeholder="Choose a supplier" />
          </SelectTrigger>
          <SelectContent>
            {suppliers.map((supplier) => (
              <SelectItem key={supplier.id} value={supplier.id}>
                {supplier.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Supplier SKU</Label>
        <Input
          className="h-8 w-40"
          value={supplierSku}
          onChange={(event) => setSupplierSku(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Unit cost</Label>
        <Input
          className="h-8 w-24"
          type="number"
          step="0.01"
          value={unitCost}
          onChange={(event) => setUnitCost(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Stock</Label>
        <Input
          className="h-8 w-20"
          type="number"
          value={stock}
          onChange={(event) => setStock(event.target.value)}
        />
      </div>
      <Button
        size="sm"
        disabled={!supplierId || !supplierSku || !unitCost || create.isPending}
        onClick={() => create.mutate()}
      >
        Add offer
      </Button>
    </div>
  );
}

function ProductRow({
  product,
  suppliers,
}: {
  product: AdminProductView;
  suppliers: SupplierView[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [price, setPrice] = useState(fromCents(product.priceCents));
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const update = useMutation({
    mutationFn: (patch: Parameters<typeof adminApi.updateProduct>[1]) =>
      adminApi.updateProduct(product.id, patch),
    onSuccess: () => {
      toast({ title: "Product updated" });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) =>
      toast({ title: "Update failed", description: (error as Error).message, variant: "destructive" }),
  });

  return (
    <>
      <tr className="border-b border-border">
        <td className="p-3">
          <button
            type="button"
            className="flex items-center gap-1.5 text-left font-medium"
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            {product.title}
          </button>
          <div className="ml-5 text-xs text-muted-foreground">{product.sku}</div>
        </td>
        <td className="p-3">
          <Select
            value={product.status}
            onValueChange={(status) =>
              update.mutate({ status: status as AdminProductView["status"] })
            }
          >
            <SelectTrigger className="h-8 w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
        </td>
        <td className="p-3">
          <div className="flex items-center gap-1.5">
            <Input
              className="h-8 w-24"
              type="number"
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            {toCents(price) !== product.priceCents && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => update.mutate({ priceCents: toCents(price) })}
              >
                Save
              </Button>
            )}
          </div>
        </td>
        <td className="p-3 text-right text-muted-foreground">
          {product.bestUnitCostCents === null ? "—" : formatMoney(product.bestUnitCostCents)}
        </td>
        <td className="p-3 text-right">
          {product.marginBps === null ? "—" : formatBps(product.marginBps)}
        </td>
        <td className="p-3 text-right">
          {product.suggestedPriceCents !== null &&
            product.suggestedPriceCents !== product.priceCents && (
              <Button
                size="sm"
                variant="ghost"
                title="Apply the suggested price from current supplier costs"
                onClick={() => {
                  setPrice(fromCents(product.suggestedPriceCents!));
                  update.mutate({ priceCents: product.suggestedPriceCents! });
                }}
              >
                <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                {formatMoney(product.suggestedPriceCents)}
              </Button>
            )}
        </td>
        <td className="p-3 text-right">
          <span className={product.availableStock === 0 ? "text-amber-700" : ""}>
            {product.availableStock}
          </span>
        </td>
      </tr>

      {expanded && (
        <tr className="border-b border-border bg-muted/40">
          <td colSpan={7} className="p-4">
            <h4 className="font-display text-sm font-semibold">Supplier offers</h4>
            {product.offers.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No supplier can fulfill this product yet.
              </p>
            ) : (
              <table className="mt-2 w-full">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="pb-1">Supplier</th>
                    <th className="pb-1">Unit cost</th>
                    <th className="pb-1">Shipping</th>
                    <th className="pb-1">Stock</th>
                    <th className="pb-1">Lead</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {product.offers.map((offer) => (
                    <OfferRow key={offer.id} offer={offer} />
                  ))}
                </tbody>
              </table>
            )}
            <AddOfferForm productId={product.id} suppliers={suppliers} />
          </td>
        </tr>
      )}
    </>
  );
}

export function ProductsPanel() {
  const { data: products, isLoading } = useQuery({
    queryKey: ["admin", "products"],
    queryFn: adminApi.listProducts,
  });
  const { data: suppliers } = useQuery({
    queryKey: ["admin", "suppliers"],
    queryFn: adminApi.listSuppliers,
  });

  if (isLoading || !products) return <Skeleton className="h-96 w-full rounded-lg" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="mr-auto font-display text-xl font-semibold">Catalog</h2>
        <NewProductDialog />
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr className="border-b border-border">
              <th className="p-3">Product</th>
              <th className="p-3">Status</th>
              <th className="p-3">Price</th>
              <th className="p-3 text-right">Best cost</th>
              <th className="p-3 text-right">Margin</th>
              <th className="p-3 text-right">Suggested</th>
              <th className="p-3 text-right">Stock</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <ProductRow key={product.id} product={product} suppliers={suppliers ?? []} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
