import type { Supplier, SupplierOffer } from "@shared/schema";

/**
 * Supplier routing: given the offers attached to a product, decide which
 * supplier should fulfill a line item for a given destination.
 *
 * Kept free of storage and I/O so it can be reasoned about (and tested) on its
 * own — callers load the candidates and hand them in.
 */

export const routingStrategies = ["balanced", "cheapest", "fastest"] as const;
export type RoutingStrategy = (typeof routingStrategies)[number];

/** Cash value assigned to one day of transit when balancing cost vs. speed. */
const LEAD_TIME_PENALTY_CENTS_PER_DAY = 150;

export type OfferWithSupplier = { offer: SupplierOffer; supplier: Supplier };

export type RoutingCandidate = {
  offerId: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  eligible: boolean;
  /** Present when `eligible` is false: why this supplier was skipped. */
  rejectedReason?: string;
  unitCostCents: number;
  shippingCostCents: number;
  handlingFeeCents: number;
  landedCostCents: number;
  leadTimeDays: number;
  score: number;
};

export type LineItemRouting = {
  productId: string;
  quantity: number;
  chosen?: RoutingCandidate;
  candidates: RoutingCandidate[];
  /** Present when nothing could fulfill the line. */
  unroutableReason?: string;
};

export type RouteLineItemInput = {
  productId: string;
  quantity: number;
  destinationCountry: string;
  offers: OfferWithSupplier[];
  strategy?: RoutingStrategy;
};

function shipsTo(supplier: Supplier, country: string): boolean {
  // An empty allow-list means the supplier ships anywhere.
  return supplier.shipsToCountries.length === 0 || supplier.shipsToCountries.includes(country);
}

function ineligibilityReason(
  { offer, supplier }: OfferWithSupplier,
  quantity: number,
  destinationCountry: string,
): string | undefined {
  if (supplier.status !== "active") return `Supplier ${supplier.name} is paused`;
  if (!offer.active) return `Offer disabled for ${supplier.name}`;
  if (offer.stockQty < quantity) {
    return `Only ${offer.stockQty} in stock at ${supplier.name}, needs ${quantity}`;
  }
  if (!shipsTo(supplier, destinationCountry)) {
    return `${supplier.name} does not ship to ${destinationCountry}`;
  }
  return undefined;
}

/** Total we pay this supplier for the line: goods + their shipping + handling. */
export function landedCost(
  { offer, supplier }: OfferWithSupplier,
  quantity: number,
): number {
  return offer.unitCostCents * quantity + offer.shippingCostCents + supplier.handlingFeeCents;
}

function scoreCandidate(
  entry: OfferWithSupplier,
  quantity: number,
  strategy: RoutingStrategy,
): number {
  const cost = landedCost(entry, quantity);
  const leadTime = entry.offer.leadTimeDays;
  switch (strategy) {
    case "cheapest":
      return cost;
    case "fastest":
      // Lead time dominates; cost only breaks ties between equally fast options.
      return leadTime * 1_000_000 + cost;
    case "balanced": {
      const withTime = cost + leadTime * LEAD_TIME_PENALTY_CENTS_PER_DAY;
      // A supplier that fails 1 in 10 orders is treated as ~10% more expensive.
      const reliabilityFactor = 2 - entry.supplier.reliability / 10_000;
      return withTime * reliabilityFactor;
    }
  }
}

/** Pick the best supplier for a single line item. */
export function routeLineItem({
  productId,
  quantity,
  destinationCountry,
  offers,
  strategy = "balanced",
}: RouteLineItemInput): LineItemRouting {
  const candidates: RoutingCandidate[] = offers.map((entry) => {
    const rejectedReason = ineligibilityReason(entry, quantity, destinationCountry);
    return {
      offerId: entry.offer.id,
      supplierId: entry.supplier.id,
      supplierCode: entry.supplier.code,
      supplierName: entry.supplier.name,
      eligible: rejectedReason === undefined,
      rejectedReason,
      unitCostCents: entry.offer.unitCostCents,
      shippingCostCents: entry.offer.shippingCostCents,
      handlingFeeCents: entry.supplier.handlingFeeCents,
      landedCostCents: landedCost(entry, quantity),
      leadTimeDays: entry.offer.leadTimeDays,
      score: scoreCandidate(entry, quantity, strategy),
    };
  });

  const eligible = candidates
    .filter((candidate) => candidate.eligible)
    .sort((a, b) => a.score - b.score || a.landedCostCents - b.landedCostCents);

  if (eligible.length === 0) {
    return {
      productId,
      quantity,
      candidates,
      unroutableReason:
        candidates.length === 0
          ? "No supplier offers this product"
          : (candidates[0].rejectedReason ?? "No eligible supplier"),
    };
  }

  return { productId, quantity, chosen: eligible[0], candidates };
}

/**
 * True when at least one supplier could ship `quantity` today. Destination is
 * optional: the storefront checks availability before an address is known.
 */
export function isAvailable(
  offers: OfferWithSupplier[],
  quantity = 1,
  country?: string,
): boolean {
  return offers.some((entry) => {
    if (entry.supplier.status !== "active" || !entry.offer.active) return false;
    if (entry.offer.stockQty < quantity) return false;
    return country === undefined || shipsTo(entry.supplier, country);
  });
}

/** Units available across all sellable offers, for storefront stock display. */
export function availableStock(offers: OfferWithSupplier[]): number {
  return offers
    .filter((entry) => entry.supplier.status === "active" && entry.offer.active)
    .reduce((total, entry) => total + entry.offer.stockQty, 0);
}

/** Cheapest landed unit cost among sellable offers, for margin display. */
export function bestUnitCost(offers: OfferWithSupplier[]): number | undefined {
  const costs = offers
    .filter((entry) => entry.supplier.status === "active" && entry.offer.active)
    .map((entry) => landedCost(entry, 1));
  return costs.length > 0 ? Math.min(...costs) : undefined;
}
