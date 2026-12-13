import { describe, expect, it } from "vitest";

import {
  clerkFrontendApi,
  securityHeaders,
  sentryCspReportUri,
} from "../security-headers";

// pk_test_ + base64("clerk.example.com$")
const publishableKey = "pk_test_Y2xlcmsuZXhhbXBsZS5jb20k";
const sentryDsn = "https://abc123@o42.ingest.us.sentry.io/7";

const header = (key: string, dev = false) =>
  securityHeaders({ clerkPublishableKey: publishableKey, sentryDsn, dev }).find(
    (h) => h.key === key,
  )?.value;

const directive = (policy: string | undefined, name: string) =>
  policy
    ?.split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `));

describe("clerkFrontendApi", () => {
  it("decodes the Frontend API host from the publishable key", () => {
    expect(clerkFrontendApi(publishableKey)).toBe("clerk.example.com");
    expect(clerkFrontendApi("pk_live_Y2xlcmsudGVuZ29sdWdhci5jb20k")).toBe(
      "clerk.tengolugar.com",
    );
  });
});

describe("sentryCspReportUri", () => {
  it("builds the project's security endpoint from the DSN", () => {
    expect(sentryCspReportUri(sentryDsn)).toBe(
      "https://o42.ingest.us.sentry.io/api/7/security/?sentry_key=abc123",
    );
  });
});

describe("securityHeaders", () => {
  it("keeps the existing headers and adds HSTS and Permissions-Policy", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    );
    expect(header("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    );
  });

  it("enforces only frame-ancestors; the full policy is report-only", () => {
    expect(header("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    const policy = header("Content-Security-Policy-Report-Only");
    expect(directive(policy, "default-src")).toBe("default-src 'self'");
    expect(directive(policy, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(policy, "object-src")).toBe("object-src 'none'");
  });

  it("allows the origins the app loads from: Clerk, Cloudinary, Maps, Sentry", () => {
    const policy = header("Content-Security-Policy-Report-Only");
    expect(directive(policy, "script-src")).toContain(
      "https://clerk.example.com",
    );
    expect(directive(policy, "script-src")).toContain(
      "https://challenges.cloudflare.com",
    );
    expect(directive(policy, "script-src")).toContain(
      "https://maps.googleapis.com",
    );
    expect(directive(policy, "connect-src")).toContain(
      "https://api.cloudinary.com",
    );
    expect(directive(policy, "connect-src")).toContain(
      "https://*.protect.clerk.com:*",
    );
    expect(directive(policy, "connect-src")).toContain(
      "https://o42.ingest.us.sentry.io",
    );
    expect(directive(policy, "img-src")).toContain(
      "https://res.cloudinary.com",
    );
    expect(directive(policy, "img-src")).toContain("https://img.clerk.com");
    expect(directive(policy, "frame-src")).toContain(
      "https://challenges.cloudflare.com",
    );
  });

  it("allows what Google Maps reported (WebAssembly labels, styles, data: workers) and the photo fetch", () => {
    const policy = header("Content-Security-Policy-Report-Only");
    expect(directive(policy, "script-src")).toContain("'wasm-unsafe-eval'");
    expect(directive(policy, "connect-src")).toContain("https://*.gstatic.com");
    expect(directive(policy, "connect-src")).toContain("data:");
    expect(directive(policy, "connect-src")).toContain("blob:");
    expect(directive(policy, "connect-src")).toContain(
      "https://res.cloudinary.com",
    );
    // Injected by Instagram's in-app browser, not by the app: stays blocked.
    expect(policy).not.toContain("facebook");
  });

  it("reports violations to Sentry outside development only", () => {
    expect(
      directive(header("Content-Security-Policy-Report-Only"), "report-uri"),
    ).toBe(
      "report-uri https://o42.ingest.us.sentry.io/api/7/security/?sentry_key=abc123",
    );
    expect(
      directive(
        header("Content-Security-Policy-Report-Only", true),
        "report-uri",
      ),
    ).toBeUndefined();
  });

  it("adds 'unsafe-eval' in development only (Next's dev runtime needs it)", () => {
    expect(
      directive(header("Content-Security-Policy-Report-Only"), "script-src"),
    ).not.toContain("'unsafe-eval'");
    expect(
      directive(
        header("Content-Security-Policy-Report-Only", true),
        "script-src",
      ),
    ).toContain("'unsafe-eval'");
  });

  it("works without a Sentry DSN (no report-uri, no ingest origin)", () => {
    const policy = securityHeaders({
      clerkPublishableKey: publishableKey,
      dev: false,
    }).find((h) => h.key === "Content-Security-Policy-Report-Only")?.value;

    expect(directive(policy, "report-uri")).toBeUndefined();
    expect(policy).not.toContain("sentry");
  });
});
