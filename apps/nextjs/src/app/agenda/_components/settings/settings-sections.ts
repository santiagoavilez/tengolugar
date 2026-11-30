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
      {
        label: "Seña",
        detail: "Cobrar una seña antes de confirmar cada reserva",
        href: "/agenda/sena",
      },
      {
        label: "Ayuda",
        detail: "Compartir tu link, activar avisos e instalar la app",
        href: "/agenda/ayuda",
      },
    ],
  },
] as const;
