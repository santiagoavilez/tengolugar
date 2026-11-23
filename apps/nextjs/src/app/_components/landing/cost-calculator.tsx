"use client";

import { useId, useState } from "react";

import { Input } from "@acme/ui/input";

import { SITE } from "~/lib/site";

const WEEKS_PER_MONTH = 4;
const MONTHLY_PRICE = Number(SITE.monthlyPrice.replace(/\./g, ""));
const pesos = (value: number) => `$${value.toLocaleString("es-AR")}`;

/** Whole, non-negative numbers only: what a professional types into these fields. */
const amount = (raw: string) => {
  const value = Number.parseInt(raw.replace(/\D/g, ""), 10);
  return Number.isNaN(value) ? 0 : value;
};

/** "Hacé la cuenta" with the professional's own gaps and price: nothing invented. */
export function CostCalculator() {
  const id = useId();
  // Example values the professional replaces with their own.
  const [gaps, setGaps] = useState("3");
  const [price, setPrice] = useState(SITE.monthlyPrice.replace(/\./g, ""));
  const lost = amount(gaps) * amount(price) * WEEKS_PER_MONTH;
  const turnsToPay =
    amount(price) > 0 ? Math.ceil(MONTHLY_PRICE / amount(price)) : 0;

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mx-auto max-w-5xl px-4 py-16 md:py-24"
    >
      <h2
        id={`${id}-title`}
        className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl"
      >
        Hacé la cuenta
      </h2>
      <p className="mt-3 max-w-xl text-lg text-muted-foreground">
        Cambiá los números por los tuyos.
      </p>
      <div className="mt-8 grid gap-8 md:grid-cols-2 md:items-end">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold">
            Huecos por semana
            <Input
              inputMode="numeric"
              value={gaps}
              onChange={(event) => setGaps(event.target.value)}
              className="h-12 text-lg tabular-nums"
            />
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Lo que cobrás un turno
            <Input
              inputMode="numeric"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className="h-12 text-lg tabular-nums"
            />
          </label>
        </div>
        <div aria-live="polite" className="border-t-2 border-foreground pt-4">
          <p className="text-muted-foreground">
            Por mes dejás de cobrar (huecos × precio × {WEEKS_PER_MONTH}{" "}
            semanas)
          </p>
          <p className="text-5xl font-extrabold tabular-nums tracking-[-0.03em] md:text-6xl">
            {pesos(lost)}
          </p>
          {turnsToPay > 0 && (
            <p className="mt-3 text-lg">
              {SITE.name} cuesta ${SITE.monthlyPrice} por mes: con{" "}
              {turnsToPay === 1
                ? "un turno extra"
                : `${turnsToPay} turnos extra`}{" "}
              ya se pagó.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
