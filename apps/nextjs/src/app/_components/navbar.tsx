"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignedIn, SignOutButton } from "@clerk/nextjs";

import { Button } from "@acme/ui/button";

import { isPublicBookingPath } from "~/lib/public-routes";

export function Navbar() {
  // The client's booking pages are full-bleed (the barber's photo is the top),
  // and the agenda has its own top bar with the push state.
  const pathname = usePathname();
  if (isPublicBookingPath(pathname) || pathname.startsWith("/agenda"))
    return null;
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <nav className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground"
          >
            T
          </span>
          Turnos
        </Link>
        <SignedIn>
          <SignOutButton redirectUrl="/">
            <Button variant="ghost" size="sm">
              Cerrar sesión
            </Button>
          </SignOutButton>
        </SignedIn>
      </nav>
    </header>
  );
}
