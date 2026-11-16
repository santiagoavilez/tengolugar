"use client";

import "./globals.css";

import ErrorPage from "./error";

/** Replaces the root layout when the layout itself fails, so it brings its own html and body. */
export default function GlobalError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
