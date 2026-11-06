import { describe, expect, it } from "vitest";

import { errorMessage } from "../trpc-error";

// Shape of a TRPCClientError for an input-validation failure: the message is
// the serialized zod issues, the readable flatten() lives in data.zodError.
const zodFailure = (zodError: {
  formErrors: string[];
  fieldErrors: Record<string, string[]>;
}) => ({
  message: '[{"code":"too_small","path":["rows",0]}]',
  data: { zodError },
});

describe("errorMessage", () => {
  it("passes server messages through", () => {
    expect(errorMessage(new Error("Ese horario ya está ocupado"))).toBe(
      "Ese horario ya está ocupado",
    );
    expect(
      errorMessage({
        message: "Ese servicio está desactivado",
        data: { zodError: null },
      }),
    ).toBe("Ese servicio está desactivado");
  });

  it("shows the first field issue of a zod failure, not the serialized payload", () => {
    expect(
      errorMessage(
        zodFailure({
          formErrors: [],
          fieldErrors: { name: ["Ingresá el nombre del servicio"] },
        }),
      ),
    ).toBe("Ingresá el nombre del servicio");
  });

  it("prefers a form-level issue and falls back to a generic Spanish message", () => {
    expect(
      errorMessage(
        zodFailure({
          formErrors: ["La hora de fin debe ser posterior a la de inicio"],
          fieldErrors: { rows: ["otro"] },
        }),
      ),
    ).toBe("La hora de fin debe ser posterior a la de inicio");
    expect(errorMessage(zodFailure({ formErrors: [], fieldErrors: {} }))).toBe(
      "Revisá los datos ingresados",
    );
  });
});
