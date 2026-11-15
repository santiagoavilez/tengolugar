import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SignInPage from "../[[...sign-in]]/page";

const { signInProps } = vi.hoisted(() => ({
  signInProps: vi.fn(),
}));

vi.mock("@clerk/nextjs", () => ({
  SignIn: (props: Record<string, unknown>) => {
    signInProps(props);
    return null;
  },
}));

describe("SignInPage", () => {
  it("lets a new Google user sign up from the sign-in page and land in the agenda", () => {
    render(<SignInPage />);

    // Without withSignUp, an OAuth sign-in for an unknown account ends in
    // "The External Account was not found." instead of creating the user.
    expect(signInProps).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/sign-in",
        routing: "path",
        withSignUp: true,
        fallbackRedirectUrl: "/agenda",
        signUpFallbackRedirectUrl: "/agenda",
      }),
    );
  });
});
