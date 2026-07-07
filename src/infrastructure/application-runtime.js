import { config } from "../config.js";
import { createJsonApplicationRuntime } from "./json-application-ports.js";
import { createPostgresApplicationRuntime } from "./postgres-application-ports.js";

export async function createApplicationRuntime() {
  if (config.storeDriver === "postgres") {
    if (!config.databaseUrl) {
      throw new Error("STORE_DRIVER=postgres exige DATABASE_URL.");
    }
    return createPostgresApplicationRuntime();
  }

  return createJsonApplicationRuntime();
}

