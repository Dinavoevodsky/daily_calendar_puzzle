import type { SupplierAdapterKey } from "@shared/schema";
import { flakyMockAdapter, manualAdapter, mockAdapter } from "./mock";
import type { SupplierAdapter } from "./types";

const adapters: Record<SupplierAdapterKey, SupplierAdapter> = {
  mock: mockAdapter,
  "flaky-mock": flakyMockAdapter,
  manual: manualAdapter,
};

/**
 * Resolve the integration for a supplier. Unknown keys fall back to the manual
 * adapter so an unrecognised supplier parks for a human instead of silently
 * dropping the order.
 */
export function getAdapter(key: SupplierAdapterKey): SupplierAdapter {
  return adapters[key] ?? manualAdapter;
}

export function listAdapters(): SupplierAdapter[] {
  return Object.values(adapters);
}

/**
 * Swap the implementation behind an adapter key. Real integrations register
 * themselves here at boot; tests use the returned restore function to put the
 * simulated adapter back.
 */
export function registerAdapter(
  key: SupplierAdapterKey,
  adapter: SupplierAdapter,
): () => void {
  const previous = adapters[key];
  adapters[key] = adapter;
  return () => {
    adapters[key] = previous;
  };
}
