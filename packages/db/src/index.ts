export * from "drizzle-orm";

// NOTE: `./client` is intentionally NOT re-exported as a value here. It opens
// the live DB connection (Node-only) and must never leak into client bundles.
// Server code imports the value from `@acme/db/client`. Only the TYPE is
// re-exported so `typeof DbClient` keeps working (erased at compile time).
export type { db } from "./client";
export * from "./schema";
export * from "./schemas";
export * from "./schedule-conflict";
export * from "./onboarding-rules";
export * from "./access-rules";
