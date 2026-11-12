/**
 * The Ajustes list. New settings (seña, Mercado Pago, recordatorios...) are a
 * new item here, never a new tab.
 */
export const SETTINGS_GROUPS = [
  {
    title: "Tu negocio",
    items: [
      {
        label: "Servicios",
        detail: "Qué hacés, cuánto dura y cuánto sale",
        href: "/agenda/servicios",
      },
      {
        label: "Horarios y días libres",
        detail: "Cuándo te pueden reservar y hasta cuándo cancelar",
        href: "/agenda/horarios",
      },
    ],
  },
] as const;
