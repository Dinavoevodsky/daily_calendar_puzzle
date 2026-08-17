import type { AdminOfferView, AdminProductView, StorefrontProduct } from "@shared/api";
import { computeMargin, DEFAULT_CURRENCY, suggestRetailPrice } from "@shared/pricing";
import type { Product, Supplier, SupplierOffer } from "@shared/schema";
import { storage } from "../db";
import { availableStock, bestUnitCost, isAvailable, type OfferWithSupplier } from "../domain/routing";

export type OfferIndex = Map<string, OfferWithSupplier[]>;

/**
 * Load offers joined to their suppliers, grouped by product. One pass over
 * both tables keeps the storefront listing free of per-product queries.
 */
export async function loadOfferIndex(productId?: string): Promise<OfferIndex> {
  const [offers, suppliers] = await Promise.all([
    storage.listOffers(productId ? { productId } : {}),
    storage.listSuppliers(),
  ]);
  const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier]));

  const index: OfferIndex = new Map();
  for (const offer of offers) {
    const supplier = supplierById.get(offer.supplierId);
    // An offer whose supplier vanished is unusable; drop it rather than crash.
    if (!supplier) continue;
    const entries = index.get(offer.productId) ?? [];
    entries.push({ offer, supplier });
    index.set(offer.productId, entries);
  }
  return index;
}

/** Fastest lead time among offers that could actually ship today. */
function fastestLeadTime(offers: OfferWithSupplier[]): number | null {
  const sellable = offers.filter(
    (entry) => entry.supplier.status === "active" && entry.offer.active && entry.offer.stockQty > 0,
  );
  if (sellable.length === 0) return null;
  return Math.min(...sellable.map((entry) => entry.offer.leadTimeDays));
}

function toStorefrontProduct(product: Product, offers: OfferWithSupplier[]): StorefrontProduct {
  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    title: product.title,
    description: product.description,
    category: product.category,
    imageUrl: product.imageUrl,
    priceCents: product.priceCents,
    compareAtPriceCents: product.compareAtPriceCents,
    currency: DEFAULT_CURRENCY,
    inStock: isAvailable(offers),
    availableStock: availableStock(offers),
    leadTimeDays: fastestLeadTime(offers),
  };
}

export async function listStorefrontProducts(): Promise<StorefrontProduct[]> {
  const [products, offerIndex] = await Promise.all([
    storage.listProducts({ status: "active" }),
    loadOfferIndex(),
  ]);
  return products.map((product) => toStorefrontProduct(product, offerIndex.get(product.id) ?? []));
}

export async function getStorefrontProductBySlug(
  slug: string,
): Promise<StorefrontProduct | undefined> {
  const product = await storage.getProductBySlug(slug);
  if (!product || product.status !== "active") return undefined;
  const offerIndex = await loadOfferIndex(product.id);
  return toStorefrontProduct(product, offerIndex.get(product.id) ?? []);
}

export function toAdminOfferView(offer: SupplierOffer, supplier: Supplier): AdminOfferView {
  return {
    id: offer.id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierCode: supplier.code,
    supplierStatus: supplier.status,
    productId: offer.productId,
    supplierSku: offer.supplierSku,
    unitCostCents: offer.unitCostCents,
    shippingCostCents: offer.shippingCostCents,
    stockQty: offer.stockQty,
    leadTimeDays: offer.leadTimeDays,
    active: offer.active,
    updatedAt: new Date(offer.updatedAt).toISOString(),
  };
}

function toAdminProductView(product: Product, offers: OfferWithSupplier[]): AdminProductView {
  const unitCost = bestUnitCost(offers);
  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    title: product.title,
    description: product.description,
    category: product.category,
    imageUrl: product.imageUrl,
    priceCents: product.priceCents,
    compareAtPriceCents: product.compareAtPriceCents,
    weightGrams: product.weightGrams,
    status: product.status,
    createdAt: new Date(product.createdAt).toISOString(),
    offers: offers
      .map((entry) => toAdminOfferView(entry.offer, entry.supplier))
      .sort((a, b) => a.unitCostCents - b.unitCostCents),
    bestUnitCostCents: unitCost ?? null,
    marginBps: unitCost === undefined ? null : computeMargin(product.priceCents, unitCost).marginBps,
    suggestedPriceCents: unitCost === undefined ? null : suggestRetailPrice(unitCost),
    availableStock: availableStock(offers),
  };
}

export async function listAdminProducts(): Promise<AdminProductView[]> {
  const [products, offerIndex] = await Promise.all([storage.listProducts(), loadOfferIndex()]);
  return products.map((product) => toAdminProductView(product, offerIndex.get(product.id) ?? []));
}

export async function getAdminProduct(id: string): Promise<AdminProductView | undefined> {
  const product = await storage.getProduct(id);
  if (!product) return undefined;
  const offerIndex = await loadOfferIndex(product.id);
  return toAdminProductView(product, offerIndex.get(product.id) ?? []);
}
