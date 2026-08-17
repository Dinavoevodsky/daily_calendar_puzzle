import type {
  AdminMetrics,
  AdminOfferView,
  AdminOrderDetail,
  AdminOrderSummary,
  AdminProductView,
  CheckoutResponse,
  CustomerOrderView,
  RoutingPreview,
  StorefrontProduct,
  SupplierView,
  WorkerTickResult,
} from "@shared/api";
import type {
  CheckoutRequest,
  ProductInput,
  SupplierInput,
  SupplierOfferInput,
} from "@shared/schema";

/** Typed client for the storefront and admin APIs. */

const ADMIN_TOKEN_KEY = "dropship.adminToken";

export function getAdminToken(): string {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(ADMIN_TOKEN_KEY) ?? "";
}

export function setAdminToken(token: string): void {
  if (typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
  else localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  admin?: boolean;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.admin) headers["x-admin-token"] = getAdminToken();

  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    credentials: "include",
  });

  if (!response.ok) {
    // The API answers with { message, details? }; fall back to the status text
    // for anything that is not JSON (a proxy error page, for instance).
    let message = response.statusText;
    let details: unknown;
    try {
      const payload = await response.json();
      message = payload.message ?? message;
      details = payload.details;
    } catch {
      /* keep the status text */
    }
    throw new ApiError(response.status, message, details);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/* ------------------------------ Storefront ----------------------------- */

export const shopApi = {
  listProducts: () => request<StorefrontProduct[]>("/api/shop/products"),
  getProduct: (slug: string) => request<StorefrontProduct>(`/api/shop/products/${slug}`),
  checkout: (payload: CheckoutRequest) =>
    request<CheckoutResponse>("/api/shop/checkout", { method: "POST", body: payload }),
  trackOrder: (orderNumber: string, email: string) =>
    request<CustomerOrderView>(
      `/api/shop/orders/${encodeURIComponent(orderNumber)}?email=${encodeURIComponent(email)}`,
    ),
};

/* -------------------------------- Admin -------------------------------- */

export const adminApi = {
  metrics: () => request<AdminMetrics>("/api/admin/metrics", { admin: true }),

  listProducts: () => request<AdminProductView[]>("/api/admin/products", { admin: true }),
  createProduct: (input: ProductInput) =>
    request<AdminProductView>("/api/admin/products", { method: "POST", body: input, admin: true }),
  updateProduct: (id: string, patch: Partial<ProductInput>) =>
    request<AdminProductView>(`/api/admin/products/${id}`, {
      method: "PATCH",
      body: patch,
      admin: true,
    }),

  listSuppliers: () => request<SupplierView[]>("/api/admin/suppliers", { admin: true }),
  createSupplier: (input: SupplierInput) =>
    request<SupplierView>("/api/admin/suppliers", { method: "POST", body: input, admin: true }),
  updateSupplier: (id: string, patch: Partial<SupplierInput>) =>
    request<SupplierView>(`/api/admin/suppliers/${id}`, {
      method: "PATCH",
      body: patch,
      admin: true,
    }),

  createOffer: (input: SupplierOfferInput) =>
    request<AdminOfferView>("/api/admin/offers", { method: "POST", body: input, admin: true }),
  updateOffer: (id: string, patch: Partial<Omit<SupplierOfferInput, "supplierId" | "productId">>) =>
    request<AdminOfferView>(`/api/admin/offers/${id}`, {
      method: "PATCH",
      body: patch,
      admin: true,
    }),

  listOrders: () => request<AdminOrderSummary[]>("/api/admin/orders", { admin: true }),
  getOrder: (id: string) => request<AdminOrderDetail>(`/api/admin/orders/${id}`, { admin: true }),
  rerouteOrder: (id: string, strategy: string) =>
    request<{ detail: AdminOrderDetail; unroutable: { title: string; reason: string }[] }>(
      `/api/admin/orders/${id}/reroute`,
      { method: "POST", body: { strategy }, admin: true },
    ),
  cancelOrder: (id: string, reason: string) =>
    request<AdminOrderDetail>(`/api/admin/orders/${id}/cancel`, {
      method: "POST",
      body: { reason },
      admin: true,
    }),

  retryFulfillment: (id: string) =>
    request<AdminOrderDetail>(`/api/admin/fulfillments/${id}/retry`, {
      method: "POST",
      body: {},
      admin: true,
    }),
  cancelFulfillment: (id: string, reason: string) =>
    request<AdminOrderDetail>(`/api/admin/fulfillments/${id}/cancel`, {
      method: "POST",
      body: { reason },
      admin: true,
    }),
  recordTracking: (
    id: string,
    tracking: { carrier: string; trackingNumber: string; trackingUrl?: string },
  ) =>
    request<AdminOrderDetail>(`/api/admin/fulfillments/${id}/tracking`, {
      method: "POST",
      body: tracking,
      admin: true,
    }),

  previewRouting: (input: {
    items: { productId: string; quantity: number }[];
    destinationCountry: string;
    strategy: string;
  }) => request<RoutingPreview>("/api/admin/routing/preview", {
    method: "POST",
    body: input,
    admin: true,
  }),

  runWorker: () =>
    request<WorkerTickResult>("/api/admin/worker/tick", { method: "POST", body: {}, admin: true }),
};
