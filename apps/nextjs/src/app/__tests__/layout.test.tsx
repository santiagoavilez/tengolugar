import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import RootLayout from "../layout";

vi.mock("next/font/google", () => ({
  Plus_Jakarta_Sans: () => ({ variable: "" }),
}));
const clerkProps = vi.hoisted((): { current: Record<string, unknown> } => ({
  current: {},
}));
vi.mock("@clerk/nextjs", () => ({
  ClerkProvider: ({
    children,
    ...props
  }: { children: React.ReactNode } & Record<string, unknown>) => {
    clerkProps.current = props;
    return children;
  },
}));
vi.mock("~/trpc/react", () => ({
  TRPCReactProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../_components/navbar", () => ({ Navbar: () => null }));
vi.mock("@acme/ui/toast", () => ({ Toaster: () => null }));
vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://tengolugar.example" },
}));
vi.mock("@vercel/analytics/next", () => ({
  Analytics: () => <i data-testid="vercel-analytics" />,
}));
vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: () => <i data-testid="vercel-speed-insights" />,
}));

describe("RootLayout", () => {
  it("mounts Vercel Web Analytics and Speed Insights on every page", () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>page</p>
      </RootLayout>,
    );

    expect(html).toContain("vercel-analytics");
    expect(html).toContain("vercel-speed-insights");
    expect(html).toContain("<p>page</p>");
  });

  it("points Clerk to the app's own sign-in page, not its hosted one", () => {
    renderToStaticMarkup(
      <RootLayout>
        <p>page</p>
      </RootLayout>,
    );

    expect(clerkProps.current.signInUrl).toBe("/sign-in");
  });
});
