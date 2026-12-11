// Every table except Account MUST carry an `accountId` column (FK to Account.id)
// so data is isolated per account (an individual barber or a shop). Exceptions:
// rate_limit and trial_phone are global abuse data; signup tables predate accounts.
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
export * from "./signup-phone";
export * from "./whatsapp-message";
export * from "./agenda-copilot-trace";
export * from "./agenda-copilot-usage";
