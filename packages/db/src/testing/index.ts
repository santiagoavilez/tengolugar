// Test-only entry point (`@acme/db/testing`). Never import from the main barrel:
// it pulls `pg` and a migrations path that must not reach app bundles.
export * from "./harness";
export * from "./guard";
