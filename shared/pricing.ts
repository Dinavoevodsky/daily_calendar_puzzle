/**
 * Money helpers shared by the storefront, the admin UI and the server.
 *
 * Everything is integer cents. The only place a float appears is at the
 * formatting boundary and inside margin percentages.
 */

export const DEFAULT_CURRENCY = "USD";

/** Flat retail shipping the storefront charges the customer. */
export const CUSTOMER_SHIPPING_CENTS = 495;

/** Orders at or above this subtotal ship free. */
export const FREE_SHIPPING_THRESHOLD_CENTS = 6000;

export function formatMoney(cents: number, currency = DEFAULT_CURRENCY): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

/** Retail shipping for a given merchandise subtotal. */
export function shippingForSubtotal(subtotalCents: number): number {
  if (subtotalCents <= 0) return 0;
  return subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : CUSTOMER_SHIPPING_CENTS;
}

export type PricingRule = {
  /** Markup applied to landed supplier cost, in basis points (5000 = +50%). */
  marginBps: number;
  /** Fixed handling added after markup. */
  flatMarkupCents: number;
  /** Round the result up to the nearest step, then subtract `charmCents`. */
  roundToCents: number;
  charmCents: number;
};

export const DEFAULT_PRICING_RULE: PricingRule = {
  marginBps: 6000,
  flatMarkupCents: 200,
  roundToCents: 100,
  charmCents: 1,
};

/**
 * Suggest a retail price from landed cost. Used by the admin "suggest price"
 * action so pricing stays consistent as supplier costs move.
 */
export function suggestRetailPrice(
  landedCostCents: number,
  rule: PricingRule = DEFAULT_PRICING_RULE,
): number {
  if (landedCostCents <= 0) return 0;
  const marked = Math.round(landedCostCents * (1 + rule.marginBps / 10_000)) + rule.flatMarkupCents;
  if (rule.roundToCents <= 0) return marked;
  const rounded = Math.ceil(marked / rule.roundToCents) * rule.roundToCents;
  return Math.max(0, rounded - rule.charmCents);
}

/** Profit in cents and margin in basis points of revenue. */
export function computeMargin(revenueCents: number, costCents: number) {
  const profitCents = revenueCents - costCents;
  const marginBps = revenueCents > 0 ? Math.round((profitCents / revenueCents) * 10_000) : 0;
  return { profitCents, marginBps };
}

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(1)}%`;
}
