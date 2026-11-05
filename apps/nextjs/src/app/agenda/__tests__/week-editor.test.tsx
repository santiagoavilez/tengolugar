import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Week } from "~/lib/schedule-week";
import { emptyWeek, suggestedWeek, validateWeek } from "~/lib/schedule-week";
import { WeekEditor } from "../_components/schedule/week-editor";

const setup = (
  week: Week,
  extra: Partial<Parameters<typeof WeekEditor>[0]> = {},
) => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  render(
    <WeekEditor
      week={week}
      problems={validateWeek(week)}
      dirty={false}
      isPending={false}
      onChange={onChange}
      onSave={onSave}
      {...extra}
    />,
  );
  return { onChange, onSave };
};

describe("week editor", () => {
  it("lists the days Monday first with Sunday last", () => {
    setup(emptyWeek());
    const names = screen
      .getAllByRole("switch")
      .map((s) => s.getAttribute("aria-label"));
    expect(names).toEqual([
      "Lunes",
      "Martes",
      "Miércoles",
      "Jueves",
      "Viernes",
      "Sábado",
      "Domingo",
    ]);
  });

  it("shows closed days as closed and open days with their ranges", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "13:00" }];
    setup(week);
    expect(screen.getByRole("switch", { name: "Lunes" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Martes" })).not.toBeChecked();
    expect(screen.getByLabelText("Lunes: inicio del horario 1")).toHaveValue(
      "09:00",
    );
  });

  it("opening a day adds a default range, closing it clears its ranges", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "13:00" }];
    const { onChange } = setup(week);

    fireEvent.click(screen.getByRole("switch", { name: "Martes" }));
    expect(onChange.mock.calls[0]?.[0][2]).toEqual([
      { start: "09:00", end: "18:00" },
    ]);

    fireEvent.click(screen.getByRole("switch", { name: "Lunes" }));
    expect(onChange.mock.calls[1]?.[0][1]).toEqual([]);
  });

  it("adds a range after the last one and removes a range", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "13:00" }];
    const { onChange } = setup(week);

    fireEvent.click(
      screen.getByRole("button", { name: "Agregar horario al Lunes" }),
    );
    expect(onChange.mock.calls[0]?.[0][1]).toEqual([
      { start: "09:00", end: "13:00" },
      { start: "13:00", end: "17:00" },
    ]);

    fireEvent.click(
      screen.getByRole("button", { name: "Quitar horario 1 del Lunes" }),
    );
    expect(onChange.mock.calls[1]?.[0][1]).toEqual([]);
  });

  it("edits a time", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "13:00" }];
    const { onChange } = setup(week);
    fireEvent.change(screen.getByLabelText("Lunes: fin del horario 1"), {
      target: { value: "14:30" },
    });
    expect(onChange.mock.calls[0]?.[0][1]).toEqual([
      { start: "09:00", end: "14:30" },
    ]);
  });

  it("copies Monday to the weekdays and fills the suggested week", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "13:00" }];
    const { onChange } = setup(week);
    fireEvent.click(screen.getByRole("button", { name: /copiar el lunes/i }));
    expect(onChange.mock.calls[0]?.[0][5]).toEqual(week[1]);
  });

  it("offers the suggested schedule only while nothing is open", () => {
    const { onChange } = setup(emptyWeek());
    fireEvent.click(
      screen.getByRole("button", { name: /usar horario sugerido/i }),
    );
    expect(onChange).toHaveBeenCalledWith(suggestedWeek());
  });

  it("hides the suggestion once some day is open", () => {
    setup(suggestedWeek());
    expect(
      screen.queryByRole("button", { name: /usar horario sugerido/i }),
    ).not.toBeInTheDocument();
  });

  it("shows which day is wrong and blocks saving", () => {
    const week = emptyWeek();
    week[4] = [
      { start: "09:00", end: "17:00" },
      { start: "16:00", end: "20:00" },
    ];
    const { onSave } = setup(week, { dirty: true });
    expect(
      within(screen.getByRole("alert")).getByText(
        "Jueves: los horarios se superponen",
      ),
    ).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Guardar horarios" });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("saves only when there are unsaved changes, and says so", () => {
    const { onSave } = setup(suggestedWeek(), { dirty: true });
    expect(screen.getByText("Tenés cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar horarios" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("disables saving when nothing changed", () => {
    setup(suggestedWeek());
    expect(
      screen.getByRole("button", { name: "Guardar horarios" }),
    ).toBeDisabled();
    expect(
      screen.queryByText("Tenés cambios sin guardar"),
    ).not.toBeInTheDocument();
  });
});
