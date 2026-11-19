import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { esES } from "@clerk/localizations";
import { ClerkProvider } from "@clerk/nextjs";

import { cn } from "@acme/ui";
import { Toaster } from "@acme/ui/toast";

import { TRPCReactProvider } from "~/trpc/react";
import { Navbar } from "./_components/navbar";
import { VercelInsights } from "./_components/vercel-insights";
import { appOrigin } from "./agenda/_components/public-config";

import "@acme/ui/theme.css";
import "~/app/globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  // Makes every relative URL below (og:image, canonical) absolute.
  metadataBase: new URL(appOrigin),
  title: "Tengo Lugar",
  description: "Agenda de turnos para tu negocio.",
  openGraph: {
    type: "website",
    siteName: "Tengo Lugar",
    locale: "es_AR",
    title: "Tengo Lugar",
    description: "Agenda de turnos para tu negocio.",
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "Tengo Lugar" }],
  },
  twitter: { card: "summary_large_image" },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Tengo Lugar",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#075A2D",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    // Without signInUrl Clerk falls back to its hosted pages, and the
    // <SignIn withSignUp> Google sign-up hangs on its sso-callback.
    <ClerkProvider localization={esES} signInUrl="/sign-in">
      <html lang="es" className={sans.variable} suppressHydrationWarning>
        <body
          className={cn(
            "min-h-screen bg-background font-sans text-foreground antialiased",
          )}
        >
          <Navbar />
          <TRPCReactProvider>{props.children}</TRPCReactProvider>
          <Toaster richColors />
          <VercelInsights />
        </body>
      </html>
    </ClerkProvider>
  );
}
