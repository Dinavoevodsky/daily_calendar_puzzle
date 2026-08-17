import type { Express } from "express";
import type { Server } from "http";
import { config } from "./config";
import { storageKind } from "./db";
import { startFulfillmentWorker } from "./jobs/worker";
import { log } from "./logger";
import { adminRouter } from "./routes/admin";
import { shopRouter } from "./routes/shop";
import { seedDemoData } from "./seed";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  if (config.seedDemoData) {
    await seedDemoData();
  }

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", storage: storageKind, worker: config.worker.enabled });
  });

  app.use("/api/shop", shopRouter);
  app.use("/api/admin", adminRouter);

  startFulfillmentWorker();
  log(`drop shipping API ready (storage: ${storageKind})`);

  return httpServer;
}
