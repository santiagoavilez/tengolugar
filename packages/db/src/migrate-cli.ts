import { describeError, runMigrations } from "./migrate";

const url = process.env.POSTGRES_URL;
if (!url) {
  console.error("Missing POSTGRES_URL");
  process.exit(1);
}

try {
  // Migrations need a direct (session) connection, not the transaction pooler.
  const { applied, alreadyApplied } = await runMigrations(
    url.replace(":6543", ":5432"),
  );
  console.log(
    applied.length
      ? `Applied: ${applied.join(", ")}`
      : `Nothing to apply (${alreadyApplied} migrations already applied)`,
  );
} catch (e) {
  console.error(`Migration failed:\n${describeError(e)}`);
  process.exitCode = 1;
}
