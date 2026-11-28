"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignedIn, SignOutButton } from "@clerk/nextjs";

import { Button } from "@acme/ui/button";

import { isPublicBookingPath } from "~/lib/public-routes";

export function Navbar() {
  // The client's booking pages are full-bleed (the barber's photo is the top),
  // the agenda has its own top bar with the push state, and the landing has
  // its own header with the sections and the trial. The demo entry has its own bar too.
  const pathname = usePathname();
  if (
    pathname === "/" ||
    pathname === "/probar" ||
    isPublicBookingPath(pathname) ||
    pathname.startsWith("/agenda")
  )
    return null;
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <nav className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
        <Link href="/" className="flex items-center">
          <Image
            src="/brand/tengolugar-horizontal.svg"
            alt="Tengo Lugar"
            width={112}
            height={28}
            unoptimized
            priority
          />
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
