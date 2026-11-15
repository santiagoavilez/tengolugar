// Every table except Account MUST carry an `accountId` column (FK to Account.id)
// so data is isolated per account (an individual barber or a shop). The one
// exception is `rate_limit`: per-IP abuse counters with no tenant data.
export * from "./account";
export * from "./catalog";
export * from "./schedule";
export * from "./booking";
export * from "./push";
export * from "./reminder";
export * from "./notification";
export * from "./waitlist";
export * from "./rate-limit";
export * from "./gallery";
export * from "./photo-deletion";
export * from "./client-note";
export * from "./phone-verification";
export * from "./relations";
