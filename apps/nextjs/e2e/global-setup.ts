import { execSync } from "node:child_process";
import { createClerkClient } from "@clerk/backend";
import { clerkSetup } from "@clerk/testing/playwright";
import pg from "pg";

import {
  E2E_ADMIN_DATABASE_URL,
  E2E_DATABASE_URL,
  E2E_DB_NAME,
  E2E_USER_EMAIL,
} from "./test-config";

const assertTestKeys = (): { secretKey: string } => {
  const secretKey = process.env.CLERK_SECRET_KEY ?? "";
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  if (
    !secretKey.startsWith("sk_test_") ||
    !publishableKey.startsWith("pk_test_")
  ) {
    throw new Error(
      "[e2e] CLERK_SECRET_KEY / NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY must be Clerk DEVELOPMENT keys (sk_test_ / pk_test_) in the root .env. Refusing to run e2e against anything else.",
    );
  }
  return { secretKey };
};

/** Creates the e2e database inside the test Postgres if missing, then migrates it. */
const prepareDatabase = async (): Promise<void> => {
  const admin = new pg.Client({ connectionString: E2E_ADMIN_DATABASE_URL });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `[e2e] Cannot reach the test Postgres on localhost:5433. Run "pnpm db:test:up" first. (${String(error)})`,
    );
  }
  try {
    const { rowCount } = await admin.query(
      "select 1 from pg_database where datname = $1",
      [E2E_DB_NAME],
    );
    if (!rowCount) await admin.query(`create database ${E2E_DB_NAME}`);
  } finally {
    await admin.end();
  }
  execSync("pnpm --filter @acme/db db:migrate", {
    stdio: "inherit",
    env: { ...process.env, POSTGRES_URL: E2E_DATABASE_URL },
  });
  // Every spec books from 127.0.0.1: the last run's hits must not push this
  // run over the per-IP abuse limits.
  const e2e = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await e2e.connect();
  try {
    await e2e.query("truncate rate_limit");
  } finally {
    await e2e.end();
  }
};

/** Finds or creates the Clerk test user and returns its id. */
const ensureClerkUser = async (secretKey: string): Promise<string> => {
  const clerkClient = createClerkClient({ secretKey });
  const { data } = await clerkClient.users.getUserList({
    emailAddress: [E2E_USER_EMAIL],
  });
  const existing = data[0];
  if (existing) return existing.id;
  const created = await clerkClient.users.createUser({
    emailAddress: [E2E_USER_EMAIL],
    firstName: "E2E",
    lastName: "Barber",
    skipPasswordRequirement: true,
  });
  return created.id;
};

export default async function globalSetup(): Promise<void> {
  const { secretKey } = assertTestKeys();
  await prepareDatabase();
  await clerkSetup();
  process.env.E2E_CLERK_USER_ID = await ensureClerkUser(secretKey);
}
