import { Router, type Response } from "express";
import { z } from "zod";
import {
  productInputSchema,
  productPatchSchema,
  supplierInputSchema,
  supplierOfferInputSchema,
  supplierOfferPatchSchema,
  supplierPatchSchema,
} from "@shared/schema";
import { asyncHandler, HttpError, parseBody, requireAdmin } from "../middleware";
import { storage } from "../db";
import { routingStrategies } from "../domain/routing";
import { listAdapters } from "../suppliers/registry";
import { getAdminProduct, listAdminProducts, toAdminOfferView } from "../services/catalog";
import {
  cancelFulfillment,
  cancelOrder,
  recordManualShipment,
  rerouteOrder,
  retryFulfillment,
  runFulfillmentTick,
} from "../services/fulfillment";
import { buildMetrics, listSupplierViews } from "../services/metrics";
import { getAdminOrderDetail, listAdminOrders, previewRouting } from "../services/orders";

/** Operator API. Every route requires the admin token. */
export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get(
  "/metrics",
  asyncHandler(async (_req, res) => {
    res.json(await buildMetrics());
  }),
);

adminRouter.get(
  "/adapters",
  asyncHandler(async (_req, res) => {
    res.json(listAdapters().map(({ key, label }) => ({ key, label })));
  }),
);

/* ----------------------------- Products ---------------------------- */

adminRouter.get(
  "/products",
  asyncHandler(async (_req, res) => {
    res.json(await listAdminProducts());
  }),
);

adminRouter.post(
  "/products",
  asyncHandler(async (req, res) => {
    const input = parseBody(productInputSchema, req.body);
    if (await storage.getProductBySku(input.sku)) {
      throw new HttpError(409, `A product with SKU ${input.sku} already exists`);
    }
    if (await storage.getProductBySlug(input.slug)) {
      throw new HttpError(409, `A product with slug ${input.slug} already exists`);
    }
    const product = await storage.createProduct(input);
    res.status(201).json(await getAdminProduct(product.id));
  }),
);

adminRouter.patch(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const patch = parseBody(productPatchSchema, req.body);
    if (patch.sku) {
      const clash = await storage.getProductBySku(patch.sku);
      if (clash && clash.id !== req.params.id) {
        throw new HttpError(409, `A product with SKU ${patch.sku} already exists`);
      }
    }
    if (patch.slug) {
      const clash = await storage.getProductBySlug(patch.slug);
      if (clash && clash.id !== req.params.id) {
        throw new HttpError(409, `A product with slug ${patch.slug} already exists`);
      }
    }
    const updated = await storage.updateProduct(req.params.id, patch);
    if (!updated) throw new HttpError(404, "Product not found");
    res.json(await getAdminProduct(updated.id));
  }),
);

/* ----------------------------- Suppliers --------------------------- */

adminRouter.get(
  "/suppliers",
  asyncHandler(async (_req, res) => {
    res.json(await listSupplierViews());
  }),
);

adminRouter.post(
  "/suppliers",
  asyncHandler(async (req, res) => {
    const input = parseBody(supplierInputSchema, req.body);
    if (await storage.getSupplierByCode(input.code)) {
      throw new HttpError(409, `A supplier with code ${input.code} already exists`);
    }
    const supplier = await storage.createSupplier(input);
    res.status(201).json(supplier);
  }),
);

adminRouter.patch(
  "/suppliers/:id",
  asyncHandler(async (req, res) => {
    const patch = parseBody(supplierPatchSchema, req.body);
    if (patch.code) {
      const clash = await storage.getSupplierByCode(patch.code);
      if (clash && clash.id !== req.params.id) {
        throw new HttpError(409, `A supplier with code ${patch.code} already exists`);
      }
    }
    const updated = await storage.updateSupplier(req.params.id, patch);
    if (!updated) throw new HttpError(404, "Supplier not found");
    res.json(updated);
  }),
);

/* ------------------------------ Offers ----------------------------- */

adminRouter.get(
  "/offers",
  asyncHandler(async (req, res) => {
    const productId = typeof req.query.productId === "string" ? req.query.productId : undefined;
    const supplierId = typeof req.query.supplierId === "string" ? req.query.supplierId : undefined;
    const [offers, suppliers] = await Promise.all([
      storage.listOffers({ productId, supplierId }),
      storage.listSuppliers(),
    ]);
    const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
    res.json(
      offers.flatMap((offer) => {
        const supplier = supplierById.get(offer.supplierId);
        return supplier ? [toAdminOfferView(offer, supplier)] : [];
      }),
    );
  }),
);

adminRouter.post(
  "/offers",
  asyncHandler(async (req, res) => {
    const input = parseBody(supplierOfferInputSchema, req.body);
    const [supplier, product] = await Promise.all([
      storage.getSupplier(input.supplierId),
      storage.getProduct(input.productId),
    ]);
    if (!supplier) throw new HttpError(404, "Supplier not found");
    if (!product) throw new HttpError(404, "Product not found");

    const existing = await storage.listOffers({
      productId: input.productId,
      supplierId: input.supplierId,
    });
    if (existing.length > 0) {
      throw new HttpError(409, `${supplier.name} already has an offer for ${product.title}`);
    }

    const offer = await storage.createOffer(input);
    res.status(201).json(toAdminOfferView(offer, supplier));
  }),
);

adminRouter.patch(
  "/offers/:id",
  asyncHandler(async (req, res) => {
    const patch = parseBody(supplierOfferPatchSchema, req.body);
    const updated = await storage.updateOffer(req.params.id, patch);
    if (!updated) throw new HttpError(404, "Offer not found");
    const supplier = await storage.getSupplier(updated.supplierId);
    if (!supplier) throw new HttpError(404, "Supplier not found");
    res.json(toAdminOfferView(updated, supplier));
  }),
);

/* ------------------------------ Orders ----------------------------- */

adminRouter.get(
  "/orders",
  asyncHandler(async (req, res) => {
    const limit = Number.parseInt(String(req.query.limit ?? "100"), 10);
    res.json(await listAdminOrders(Number.isFinite(limit) ? Math.min(limit, 500) : 100));
  }),
);

adminRouter.get(
  "/orders/:id",
  asyncHandler(async (req, res) => {
    const detail = await getAdminOrderDetail(req.params.id);
    if (!detail) throw new HttpError(404, "Order not found");
    res.json(detail);
  }),
);

const strategySchema = z.object({
  strategy: z.enum(routingStrategies).default("balanced"),
});

adminRouter.post(
  "/orders/:id/reroute",
  asyncHandler(async (req, res) => {
    const { strategy } = parseBody(strategySchema, req.body ?? {});
    if (!(await storage.getOrder(req.params.id))) throw new HttpError(404, "Order not found");
    const result = await rerouteOrder(req.params.id, strategy);
    res.json({
      detail: await getAdminOrderDetail(req.params.id),
      unroutable: result.unroutable,
    });
  }),
);

const cancelSchema = z.object({
  reason: z.string().trim().min(1).max(300).default("Cancelled by operator"),
});

adminRouter.post(
  "/orders/:id/cancel",
  asyncHandler(async (req, res) => {
    const { reason } = parseBody(cancelSchema, req.body ?? {});
    if (!(await storage.getOrder(req.params.id))) throw new HttpError(404, "Order not found");
    await cancelOrder(req.params.id, reason);
    res.json(await getAdminOrderDetail(req.params.id));
  }),
);

/* --------------------------- Fulfillments -------------------------- */

/** Service actions share the "return the refreshed order" response shape. */
async function respondWithOrder(fulfillmentId: string, res: Response): Promise<void> {
  const fulfillment = await storage.getFulfillment(fulfillmentId);
  if (!fulfillment) throw new HttpError(404, "Fulfillment not found");
  res.json(await getAdminOrderDetail(fulfillment.orderId));
}

adminRouter.post(
  "/fulfillments/:id/retry",
  asyncHandler(async (req, res) => {
    const fulfillment = await storage.getFulfillment(req.params.id);
    if (!fulfillment) throw new HttpError(404, "Fulfillment not found");
    try {
      await retryFulfillment(req.params.id);
    } catch (error) {
      throw new HttpError(409, error instanceof Error ? error.message : "Cannot retry");
    }
    await respondWithOrder(req.params.id, res);
  }),
);

adminRouter.post(
  "/fulfillments/:id/cancel",
  asyncHandler(async (req, res) => {
    const { reason } = parseBody(cancelSchema, req.body ?? {});
    const fulfillment = await storage.getFulfillment(req.params.id);
    if (!fulfillment) throw new HttpError(404, "Fulfillment not found");
    try {
      await cancelFulfillment(req.params.id, reason);
    } catch (error) {
      throw new HttpError(409, error instanceof Error ? error.message : "Cannot cancel");
    }
    await respondWithOrder(req.params.id, res);
  }),
);

const trackingSchema = z.object({
  carrier: z.string().trim().min(1).max(60),
  trackingNumber: z.string().trim().min(1).max(120),
  trackingUrl: z.string().trim().url().max(500).optional(),
});

adminRouter.post(
  "/fulfillments/:id/tracking",
  asyncHandler(async (req, res) => {
    const tracking = parseBody(trackingSchema, req.body);
    const updated = await recordManualShipment(req.params.id, tracking);
    if (!updated) throw new HttpError(404, "Fulfillment not found");
    await respondWithOrder(req.params.id, res);
  }),
);

/* --------------------------- Routing & jobs ------------------------ */

const routingPreviewSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(999),
      }),
    )
    .min(1)
    .max(20),
  destinationCountry: z
    .string()
    .trim()
    .length(2)
    .transform((value) => value.toUpperCase()),
  strategy: z.enum(routingStrategies).default("balanced"),
});

adminRouter.post(
  "/routing/preview",
  asyncHandler(async (req, res) => {
    const input = parseBody(routingPreviewSchema, req.body);
    res.json(await previewRouting(input));
  }),
);

adminRouter.post(
  "/worker/tick",
  asyncHandler(async (_req, res) => {
    res.json(await runFulfillmentTick());
  }),
);
