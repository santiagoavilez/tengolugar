interface ZodFlat {
  formErrors: string[];
  fieldErrors: Record<string, string[] | undefined>;
}
interface ClientErrorLike {
  message: string;
  data?: { zodError?: ZodFlat | null } | null;
}

/**
 * User-facing text of a tRPC client error. An input-validation failure has the
 * serialized zod issues as `message`; show its first readable issue instead.
 */
export function errorMessage(error: ClientErrorLike) {
  const zodError = error.data?.zodError;
  if (!zodError) return error.message;
  return (
    zodError.formErrors[0] ??
    Object.values(zodError.fieldErrors).flat()[0] ??
    "Revisá los datos ingresados"
  );
}
