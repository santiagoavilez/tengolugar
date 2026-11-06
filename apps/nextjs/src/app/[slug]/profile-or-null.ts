import { TRPCError } from "@trpc/server";

// A malformed or unknown slug is the same 404 for the visitor.
export async function profileOrNull<T>(load: () => Promise<T>) {
  try {
    return await load();
  } catch (error) {
    if (
      error instanceof TRPCError &&
      (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")
    )
      return null;
    throw error;
  }
}
