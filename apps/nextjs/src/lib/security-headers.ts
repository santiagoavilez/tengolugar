/**
 * Response headers for every route (next.config.js loads this file with jiti,
 * so it must stay free of `~/` imports and of `process.env`: the config passes
 * the values in).
 *
 * The full Content-Security-Policy ships report-only first: violations go to
 * Sentry and nothing is blocked until the reports show the list is complete.
 * Only `frame-ancestors 'none'` is enforced, which X-Frame-Options already did.
 */

/** Frontend API host encoded in a Clerk publishable key (`pk_<env>_<base64(host$)>`). */
export const clerkFrontendApi = (publishableKey: string) =>
  atob(publishableKey.split("_")[2] ?? "").replace(/\$$/, "");

/** Sentry's security endpoint for CSP reports, derived from the DSN. */
export const sentryCspReportUri = (dsn: string) => {
  const url = new URL(dsn);
  return `${url.origin}/api${url.pathname}/security/?sentry_key=${url.username}`;
};

interface SecurityHeadersOptions {
  clerkPublishableKey: string;
  sentryDsn?: string;
  dev: boolean;
}

const contentSecurityPolicy = ({
  clerkPublishableKey,
  sentryDsn,
  dev,
}: SecurityHeadersOptions) => {
  const clerk = `https://${clerkFrontendApi(clerkPublishableKey)}`;
  const sentry = sentryDsn ? new URL(sentryDsn).origin : "";
  const directives = [
    "default-src 'self'",
    // 'unsafe-inline': Next's inline bootstrap scripts carry no nonce.
    // 'wasm-unsafe-eval': Maps compiles its label worker from WebAssembly
    // (Sentry CSP reports, 2026-12); it allows no JavaScript eval.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${dev ? "'unsafe-eval' " : ""}${clerk} https://challenges.cloudflare.com https://*.protect.clerk.com https://maps.googleapis.com https://va.vercel-scripts.com`,
    // Maps fetches styles from *.gstatic.com and its workers read data:/blob:
    // URLs (Google's Maps CSP guide); res.cloudinary.com serves our photos.
    `connect-src 'self' data: blob: ${clerk} https://*.protect.clerk.com:* https://clerk-telemetry.com https://*.clerk-telemetry.com https://api.cloudinary.com https://res.cloudinary.com https://maps.googleapis.com https://*.gstatic.com ${sentry}`.trim(),
    "img-src 'self' data: blob: https://img.clerk.com https://res.cloudinary.com https://maps.googleapis.com https://*.googleapis.com https://*.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "worker-src 'self' blob:",
    "frame-src 'self' https://challenges.cloudflare.com https://*.protect.clerk.com",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ];
  if (sentryDsn && !dev)
    directives.push(`report-uri ${sentryCspReportUri(sentryDsn)}`);
  return directives.join("; ");
};

export const securityHeaders = (options: SecurityHeadersOptions) => [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // No `preload`: leaving the browsers' preload list takes months.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  {
    key: "Content-Security-Policy-Report-Only",
    value: contentSecurityPolicy(options),
  },
];
