import { config } from "./config";
import { DbStorage } from "./db-storage";
import { MemStorage, type IStorage } from "./storage";

function createStorage(): IStorage {
  if (config.databaseUrl) {
    return DbStorage.fromUrl(config.databaseUrl);
  }
  return new MemStorage();
}

/**
 * The storage singleton used by every service. Postgres when DATABASE_URL is
 * set (run `npm run db:push` first), in-memory otherwise.
 */
export const storage: IStorage = createStorage();

export const storageKind = config.databaseUrl ? "postgres" : "memory";
