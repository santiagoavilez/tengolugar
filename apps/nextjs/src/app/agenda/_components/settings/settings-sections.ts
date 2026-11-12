/**
 * Operating settings belong here; public-page content belongs in Mi página.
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
