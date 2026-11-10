// Every table except Account MUST carry an `accountId` column (FK to Account.id)
// so data is isolated per account (an individual barber or a shop).
export * from "./account";
export * from "./catalog";
export * from "./schedule";
export * from "./booking";
export * from "./push";
export * from "./reminder";
export * from "./notification";
export * from "./waitlist";
export * from "./relations";
