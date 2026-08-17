import { useSyncExternalStore } from "react";

/**
 * Cart state, persisted in localStorage and shared across pages through
 * useSyncExternalStore — small enough not to need a state library, and it
 * survives a refresh mid-checkout.
 *
 * Only product ids and quantities live here; prices always come from the
 * server at checkout time.
 */

const STORAGE_KEY = "dropship.cart";

export type CartLine = {
  productId: string;
  slug: string;
  title: string;
  priceCents: number;
  imageUrl: string | null;
  quantity: number;
};

let lines: CartLine[] = load();
const listeners = new Set<() => void>();

function load(): CartLine[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function commit(next: CartLine[]): void {
  lines = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    /* a full or blocked localStorage must not break checkout */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const cart = {
  add(line: Omit<CartLine, "quantity">, quantity = 1): void {
    const existing = lines.find((entry) => entry.productId === line.productId);
    commit(
      existing
        ? lines.map((entry) =>
            entry.productId === line.productId
              ? { ...entry, quantity: Math.min(99, entry.quantity + quantity) }
              : entry,
          )
        : [...lines, { ...line, quantity }],
    );
  },

  setQuantity(productId: string, quantity: number): void {
    if (quantity <= 0) {
      cart.remove(productId);
      return;
    }
    commit(
      lines.map((entry) =>
        entry.productId === productId
          ? { ...entry, quantity: Math.min(99, Math.floor(quantity)) }
          : entry,
      ),
    );
  },

  remove(productId: string): void {
    commit(lines.filter((entry) => entry.productId !== productId));
  },

  clear(): void {
    commit([]);
  },
};

export function useCart(): CartLine[] {
  return useSyncExternalStore(
    subscribe,
    () => lines,
    () => [] as CartLine[],
  );
}

export function cartSubtotal(cartLines: CartLine[]): number {
  return cartLines.reduce((total, line) => total + line.priceCents * line.quantity, 0);
}

export function cartCount(cartLines: CartLine[]): number {
  return cartLines.reduce((total, line) => total + line.quantity, 0);
}
