import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";

export const metadata: Metadata = {
  title: "Iniciar sesión | Tengo Lugar",
  robots: { index: false, follow: false },
};

export default async function SignInPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // The landing's trial buttons add `prueba`: same sign-in, worded as the start.
  const trial = (await props.searchParams).prueba !== undefined;
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-bold">
          {trial ? "Creá tu agenda" : "Iniciá sesión"}
        </h1>
        {trial && (
          <p className="text-muted-foreground">
            30 días gratis, sin tarjeta y sin permanencia.
          </p>
        )}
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
