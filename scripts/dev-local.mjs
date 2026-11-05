// Starts the local dev DB, applies migrations to it and runs Next against it.
// POSTGRES_URL is set in the child env: dotenv-cli does not override variables
// that already exist, so the value in `.env` (e.g. Supabase) is never used.
import { spawnSync } from "node:child_process";

const env = {
  ...process.env,
  POSTGRES_URL: "postgres://postgres@localhost:5434/turno_barberia_dev",
};
const run = (cmd) => {
  const { status } = spawnSync(cmd, { stdio: "inherit", shell: true, env });
  if (status !== 0) process.exit(status ?? 1);
};

run("pnpm db:dev:up");
run("pnpm --filter @acme/db db:migrate");
run("pnpm --filter @acme/nextjs dev");
