import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Iniciar sesión | Tengo Lugar",
  robots: { index: false, follow: false },
};

export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-bold">Iniciá sesión</h1>
        <div className="flex justify-center">
          <SignIn
            path="/sign-in"
            routing="path"
            // There is no /sign-up page: a new Google user signs up right here
            // instead of failing with "The External Account was not found."
            withSignUp
            fallbackRedirectUrl="/agenda"
            signUpFallbackRedirectUrl="/agenda"
          />
        </div>
      </section>
    </main>
  );
}
