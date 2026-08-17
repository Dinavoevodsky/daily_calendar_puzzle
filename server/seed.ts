import type { NewProduct, NewSupplier } from "@shared/schema";
import { storage } from "./db";
import { log } from "./logger";

/**
 * Demo catalog: the physical goods that go with the calendar puzzle, sourced
 * from a mix of supplier types so routing, retries and manual handling are all
 * visible in the admin UI without anyone hand-entering data.
 *
 * Seeding is idempotent — existing rows are matched by code/SKU and left alone.
 */

type SeedSupplier = NewSupplier & { code: string };

const SUPPLIERS: SeedSupplier[] = [
  {
    code: "shenzhen-woodcraft",
    name: "Shenzhen Woodcraft Co.",
    adapter: "mock",
    handlingFeeCents: 150,
    defaultLeadTimeDays: 12,
    shipsToCountries: [],
    reliability: 9_400,
    contactEmail: "orders@shenzhen-woodcraft.example",
  },
  {
    code: "rotterdam-fulfilment",
    name: "Rotterdam Fulfilment BV",
    adapter: "mock",
    handlingFeeCents: 350,
    defaultLeadTimeDays: 3,
    shipsToCountries: ["NL", "DE", "FR", "BE", "ES", "IT", "PL", "SE", "DK", "IE"],
    reliability: 9_800,
    contactEmail: "dropship@rotterdam-fulfilment.example",
  },
  {
    code: "ohio-print-pack",
    name: "Ohio Print & Pack",
    adapter: "flaky-mock",
    handlingFeeCents: 200,
    defaultLeadTimeDays: 4,
    shipsToCountries: ["US", "CA"],
    reliability: 8_200,
    contactEmail: "fulfilment@ohio-print-pack.example",
  },
  {
    code: "kyoto-artisan",
    name: "Kyoto Artisan Woodworks",
    adapter: "manual",
    handlingFeeCents: 0,
    defaultLeadTimeDays: 21,
    shipsToCountries: [],
    reliability: 9_900,
    contactEmail: "hello@kyoto-artisan.example",
  },
];

type SeedOffer = {
  supplierCode: string;
  supplierSku: string;
  unitCostCents: number;
  shippingCostCents: number;
  stockQty: number;
  leadTimeDays: number;
};

type SeedProduct = NewProduct & { offers: SeedOffer[] };

const PRODUCTS: SeedProduct[] = [
  {
    sku: "CAL-WAL-01",
    slug: "walnut-calendar-puzzle",
    title: "Walnut Daily Calendar Puzzle",
    description:
      "The classic a-puzzle-a-day board in solid walnut, laser-cut to a 0.2 mm tolerance. Eight pieces, one date, 365 fresh problems a year.",
    category: "boards",
    imageUrl: "/products/walnut-calendar-puzzle.svg",
    priceCents: 4899,
    compareAtPriceCents: 5900,
    weightGrams: 620,
    status: "active",
    offers: [
      {
        supplierCode: "shenzhen-woodcraft",
        supplierSku: "SZ-WAL-CAL",
        unitCostCents: 1650,
        shippingCostCents: 900,
        stockQty: 420,
        leadTimeDays: 12,
      },
      {
        supplierCode: "rotterdam-fulfilment",
        supplierSku: "RTM-8891",
        unitCostCents: 2150,
        shippingCostCents: 450,
        stockQty: 85,
        leadTimeDays: 3,
      },
      {
        supplierCode: "ohio-print-pack",
        supplierSku: "OH-CAL-WALNUT",
        unitCostCents: 2050,
        shippingCostCents: 600,
        stockQty: 140,
        leadTimeDays: 4,
      },
    ],
  },
  {
    sku: "CAL-BAM-01",
    slug: "bamboo-calendar-puzzle",
    title: "Bamboo Daily Calendar Puzzle",
    description:
      "A lighter, greener take on the daily calendar puzzle. Fast-growing bamboo, water-based finish, and a slot for the piece you always lose.",
    category: "boards",
    imageUrl: "/products/bamboo-calendar-puzzle.svg",
    priceCents: 3499,
    compareAtPriceCents: null,
    weightGrams: 480,
    status: "active",
    offers: [
      {
        supplierCode: "shenzhen-woodcraft",
        supplierSku: "SZ-BAM-CAL",
        unitCostCents: 1150,
        shippingCostCents: 900,
        stockQty: 610,
        leadTimeDays: 12,
      },
      {
        supplierCode: "rotterdam-fulfilment",
        supplierSku: "RTM-8892",
        unitCostCents: 1490,
        shippingCostCents: 450,
        stockQty: 40,
        leadTimeDays: 3,
      },
    ],
  },
  {
    sku: "CAL-ACR-01",
    slug: "acrylic-calendar-puzzle-midnight",
    title: "Acrylic Calendar Puzzle — Midnight",
    description:
      "Smoked acrylic pieces on a matte black board. Heavier than it looks, and the only version that survives a toddler.",
    category: "boards",
    imageUrl: "/products/acrylic-calendar-puzzle.svg",
    priceCents: 5499,
    compareAtPriceCents: null,
    weightGrams: 750,
    status: "active",
    offers: [
      {
        supplierCode: "shenzhen-woodcraft",
        supplierSku: "SZ-ACR-MID",
        unitCostCents: 1980,
        shippingCostCents: 900,
        stockQty: 95,
        leadTimeDays: 14,
      },
      {
        supplierCode: "ohio-print-pack",
        supplierSku: "OH-ACR-MID",
        unitCostCents: 2450,
        shippingCostCents: 600,
        stockQty: 0,
        leadTimeDays: 4,
      },
    ],
  },
  {
    sku: "CAL-TRV-01",
    slug: "travel-tin-edition",
    title: "Travel Tin Edition",
    description:
      "Pocket-sized board with magnetic pieces in a hinged tin. Built for trains, waiting rooms and other places you need a small daily win.",
    category: "boards",
    imageUrl: "/products/travel-tin-edition.svg",
    priceCents: 2499,
    compareAtPriceCents: 2999,
    weightGrams: 220,
    status: "active",
    offers: [
      {
        supplierCode: "shenzhen-woodcraft",
        supplierSku: "SZ-TIN-01",
        unitCostCents: 720,
        shippingCostCents: 600,
        stockQty: 800,
        leadTimeDays: 10,
      },
      {
        supplierCode: "ohio-print-pack",
        supplierSku: "OH-TIN-01",
        unitCostCents: 990,
        shippingCostCents: 450,
        stockQty: 260,
        leadTimeDays: 3,
      },
    ],
  },
  {
    sku: "ACC-BOOK-01",
    slug: "solutions-companion-book",
    title: "Solutions Companion Book",
    description:
      "Every date, one worked solution, printed on paper you can spill coffee on. For the mornings when the board wins.",
    category: "accessories",
    imageUrl: "/products/solutions-companion-book.svg",
    priceCents: 1899,
    compareAtPriceCents: null,
    weightGrams: 310,
    status: "active",
    offers: [
      {
        supplierCode: "ohio-print-pack",
        supplierSku: "OH-BOOK-365",
        unitCostCents: 540,
        shippingCostCents: 350,
        stockQty: 320,
        leadTimeDays: 3,
      },
    ],
  },
  {
    sku: "CAL-HRT-01",
    slug: "kyoto-heirloom-edition",
    title: "Kyoto Heirloom Edition",
    description:
      "Hand-planed hinoki, joined without glue, signed on the underside. Made to order in small batches — worth the wait.",
    category: "boards",
    imageUrl: "/products/kyoto-heirloom-edition.svg",
    priceCents: 18900,
    compareAtPriceCents: null,
    weightGrams: 900,
    status: "active",
    offers: [
      {
        supplierCode: "kyoto-artisan",
        supplierSku: "KY-HEIRLOOM",
        unitCostCents: 9800,
        shippingCostCents: 2400,
        stockQty: 12,
        leadTimeDays: 21,
      },
    ],
  },
];

export async function seedDemoData(): Promise<void> {
  const supplierIdByCode = new Map<string, string>();

  for (const supplier of SUPPLIERS) {
    const existing = await storage.getSupplierByCode(supplier.code);
    const row = existing ?? (await storage.createSupplier(supplier));
    supplierIdByCode.set(supplier.code, row.id);
  }

  let createdProducts = 0;
  let createdOffers = 0;

  for (const { offers, ...product } of PRODUCTS) {
    let row = await storage.getProductBySku(product.sku);
    if (!row) {
      row = await storage.createProduct(product);
      createdProducts += 1;
    }

    const existingOffers = await storage.listOffers({ productId: row.id });
    for (const offer of offers) {
      const supplierId = supplierIdByCode.get(offer.supplierCode);
      if (!supplierId) continue;
      if (existingOffers.some((candidate) => candidate.supplierId === supplierId)) continue;

      await storage.createOffer({
        supplierId,
        productId: row.id,
        supplierSku: offer.supplierSku,
        unitCostCents: offer.unitCostCents,
        shippingCostCents: offer.shippingCostCents,
        stockQty: offer.stockQty,
        leadTimeDays: offer.leadTimeDays,
        active: true,
      });
      createdOffers += 1;
    }
  }

  if (createdProducts > 0 || createdOffers > 0) {
    log(
      `seeded ${createdProducts} products and ${createdOffers} supplier offers`,
      "seed",
    );
  }
}
