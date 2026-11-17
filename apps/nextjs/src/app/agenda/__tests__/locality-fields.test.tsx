import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ARGENTINA_PROVINCES } from "@acme/db";

import georef from "~/data/georef-ar.json";
import { fakePhoneCodePort } from "~/test/phone-code-port";
import { ProfileEditForm } from "../_components/profile-edit-form";

const defaults = {
  name: "Juan",
  whatsapp: "2984 123456",
  locationAddress: "Roca 123",
  city: "",
  province: "",
};

describe("account locality form", () => {
  it("shares exactly the 24 jurisdiction names with the suggestions dataset", () => {
    expect(ARGENTINA_PROVINCES).toHaveLength(24);
    expect(new Set(ARGENTINA_PROVINCES)).toEqual(
      new Set(georef.provincias.map((p) => p.nombre)),
    );
  });
  it("requires legacy profiles to fill locality before saving and keeps cities free text", async () => {
    const onSubmit = vi.fn();
    render(
      <ProfileEditForm
        phoneCode={fakePhoneCodePort()}
        defaultValues={defaults}
        publicLink="test/juan"
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        isPending={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Ingresá tu ciudad")).toBeInTheDocument();
    expect(screen.getByLabelText("Provincia")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "Río Negro" },
    });
    const list = document.getElementById("city-suggestions");
    expect(list?.querySelector('option[value="General Roca"]')).not.toBeNull();
    fireEvent.change(screen.getByLabelText("Provincia"), {
      target: { value: "Neuquén" },
    });
    expect(list?.querySelector('option[value="General Roca"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("Ciudad"), {
      target: { value: " Mi pueblo " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await vi.waitFor(() =>
      expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
        city: "Mi pueblo",
        province: "Neuquén",
      }),
    );
  });
});
