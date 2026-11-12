import Link from "next/link";
import { CalendarIcon, GlobeIcon, SettingsIcon, UsersIcon } from "lucide-react";

import { cn } from "@acme/ui";

const SECTIONS = [
  { id: "agenda", label: "Agenda", href: "/agenda", Icon: CalendarIcon },
  {
    id: "clientes",
    label: "Clientes",
    href: "/agenda/clientes",
    Icon: UsersIcon,
  },
  {
    id: "pagina",
    label: "Mi página",
    href: "/agenda/pagina",
    Icon: GlobeIcon,
  },
  {
    id: "ajustes",
    label: "Ajustes",
    href: "/agenda/ajustes",
    Icon: SettingsIcon,
  },
] as const;

export type AgendaSection = (typeof SECTIONS)[number]["id"];

/**
 * Bottom tabs group the day, clients, what clients see (Mi página),
 * and how the barber operates (Ajustes).
 */
export function AgendaNav(props: { current: AgendaSection }) {
  return (
    <nav
      aria-label="Secciones de tu agenda"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {SECTIONS.map(({ id, label, href, Icon }) => {
          const active = id === props.current;
          return (
            <li key={id}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-6" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
