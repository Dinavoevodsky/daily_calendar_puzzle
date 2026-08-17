import { config } from "../config";
import { log } from "../logger";
import { runFulfillmentTick } from "../services/fulfillment";

/**
 * Background loop that drives the fulfillment pipeline: it submits new purchase
 * orders to suppliers and pulls tracking back in. Everything it does is also
 * reachable through POST /api/admin/worker/tick, so tests and the admin UI can
 * step the pipeline by hand.
 */

let timer: NodeJS.Timeout | undefined;
let running = false;

async function tick(): Promise<void> {
  // Skip if the previous pass is still going; a slow supplier must not stack up.
  if (running) return;
  running = true;
  try {
    const result = await runFulfillmentTick();
    const changed =
      result.submitted + result.failed + result.manual + result.statusUpdates > 0;
    if (changed) {
      log(
        `submitted=${result.submitted} failed=${result.failed} manual=${result.manual} tracking=${result.statusUpdates}`,
        "fulfillment",
      );
    }
  } catch (error) {
    log(`tick failed: ${error instanceof Error ? error.message : error}`, "fulfillment");
  } finally {
    running = false;
  }
}

export function startFulfillmentWorker(): void {
  if (!config.worker.enabled || timer) return;
  timer = setInterval(() => void tick(), config.worker.intervalMs);
  // Don't hold the process open on shutdown.
  timer.unref?.();
  log(`worker started, every ${Math.round(config.worker.intervalMs / 1000)}s`, "fulfillment");
  void tick();
}

export function stopFulfillmentWorker(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = undefined;
}
