const SAFE_HOSTS = new Set(["localhost", "127.0.0.1", "postgres"]);

/** The harness drops schemas: refuse anything that is not a local database. */
export function assertLocalTestUrl(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("Refusing to run: TEST_DATABASE_URL is not a valid URL");
  }
  if (!SAFE_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run integration tests against non-local host "${host}"`,
    );
  }
  return url;
}
