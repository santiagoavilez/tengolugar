import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";

import { isAdminUser } from "@acme/api";

export const metadata: Metadata = {
  title: "Admin | Tengo Lugar",
  robots: { index: false, follow: false },
};

/** Back office: anyone not in ADMIN_USER_IDS gets a 404 (the API refuses too). */
export default async function AdminLayout(props: {
  children: React.ReactNode;
}) {
  const { userId } = await auth();
  if (!userId || !isAdminUser(userId)) notFound();
  return props.children;
}
