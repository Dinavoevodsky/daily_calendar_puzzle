import { Router } from "express";
import { z } from "zod";
import { checkoutSchema } from "@shared/schema";
import { asyncHandler, HttpError, parseBody } from "../middleware";
import { getStorefrontProductBySlug, listStorefrontProducts } from "../services/catalog";
import { CheckoutError, createOrder, findCustomerOrder } from "../services/orders";

/** Customer-facing storefront API. No costs or supplier details leak here. */
export const shopRouter = Router();

shopRouter.get(
  "/products",
  asyncHandler(async (_req, res) => {
    res.json(await listStorefrontProducts());
  }),
);

shopRouter.get(
  "/products/:slug",
  asyncHandler(async (req, res) => {
    const product = await getStorefrontProductBySlug(req.params.slug);
    if (!product) throw new HttpError(404, "Product not found");
    res.json(product);
  }),
);

shopRouter.post(
  "/checkout",
  asyncHandler(async (req, res) => {
    const payload = parseBody(checkoutSchema, req.body);
    try {
      const result = await createOrder(payload);
      res.status(201).json(result);
    } catch (error) {
      if (error instanceof CheckoutError) {
        throw new HttpError(error.status, error.message, error.details);
      }
      throw error;
    }
  }),
);

const orderLookupSchema = z.object({ email: z.string().trim().email() });

shopRouter.get(
  "/orders/:orderNumber",
  asyncHandler(async (req, res) => {
    const { email } = parseBody(orderLookupSchema, req.query);
    const order = await findCustomerOrder(req.params.orderNumber, email);
    // Same response whether the order is missing or the email does not match,
    // so order numbers cannot be probed.
    if (!order) throw new HttpError(404, "No order found for that number and email");
    res.json(order);
  }),
);
