/** Runtime configuration for the drop shipping system, read once at boot. */

const isProduction = process.env.NODE_ENV === "production";

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

export const config = {
  isProduction,
  databaseUrl: process.env.DATABASE_URL,

  /**
   * Token required by every /api/admin route. Outside production a known dev
   * token is used so the admin UI works out of the box; in production the admin
   * API stays locked until an explicit token is configured.
   */
  adminToken: process.env.ADMIN_TOKEN ?? (isProduction ? undefined : "dev-admin-token"),

  /** Seed demo catalog/suppliers on boot (default on for in-memory storage). */
  seedDemoData: boolFromEnv("SEED_DEMO_DATA", !process.env.DATABASE_URL),

  worker: {
    enabled: boolFromEnv("FULFILLMENT_WORKER", true),
    /** How often the worker submits new POs and polls supplier status. */
    intervalMs: intFromEnv("FULFILLMENT_WORKER_INTERVAL_MS", 15_000),
    /** Give up submitting to a supplier after this many failed attempts. */
    maxSubmitAttempts: intFromEnv("FULFILLMENT_MAX_ATTEMPTS", 4),
    /** Base delay for exponential retry backoff. */
    retryBackoffMs: intFromEnv("FULFILLMENT_RETRY_BACKOFF_MS", 30_000),
  },

  /**
   * Simulated supplier clock: how many real milliseconds represent one day of
   * transit. Keeps the demo observable without waiting a week for a delivery.
   */
  simulatedDayMs: intFromEnv("SIMULATED_DAY_MS", 20_000),
} as const;
