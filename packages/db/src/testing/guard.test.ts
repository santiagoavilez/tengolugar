import { describe, expect, it } from "vitest";

import { assertLocalTestUrl } from "./guard";

describe("assertLocalTestUrl", () => {
  it.each([
    "postgres://postgres:postgres@localhost:5433/t",
    "postgresql://u:p@127.0.0.1:5433/t",
    "postgres://u:p@postgres:5432/t",
  ])("accepts %s", (url) => {
    expect(() => assertLocalTestUrl(url)).not.toThrow();
  });

  it.each([
    "postgres://u:p@db.abcdef.supabase.co:5432/postgres",
    "postgres://u:p@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
    "postgres://u:p@localhost.evil.com:5432/t",
    "not a url",
  ])("refuses %s", (url) => {
    expect(() => assertLocalTestUrl(url)).toThrow(/refus/i);
  });
});
