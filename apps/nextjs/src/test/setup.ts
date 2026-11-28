import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
});

// Next.js navigation hooks do not work outside the Next runtime.
vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  })),
  usePathname: vi.fn(() => "/"),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useParams: vi.fn(() => ({})),
}));

// Default Clerk mock: signed-out visitor. Override per test with
// `vi.mocked(useAuth).mockReturnValue(...)`. To test role DENIAL, override
// `Protect` too: the default passthrough renders children for everyone.
vi.mock("@clerk/nextjs", () => ({
  useUser: vi.fn(() => ({ user: null, isLoaded: true, isSignedIn: false })),
  useAuth: vi.fn(() => ({
    userId: null,
    orgId: null,
    isLoaded: true,
    isSignedIn: false,
    getToken: vi.fn().mockResolvedValue(null),
  })),
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  SignOutButton: ({ children }: { children: React.ReactNode }) => children,
  SignedIn: () => null,
  SignedOut: ({ children }: { children: React.ReactNode }) => children,
  useSignIn: vi.fn(() => ({ isLoaded: false })),
  SignIn: () => null,
  Protect: ({ children }: { children: React.ReactNode }) => children,
}));
