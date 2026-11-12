import Link from "next/link";
import { CalendarIcon, SettingsIcon, UserIcon } from "lucide-react";

import { cn } from "@acme/ui";

const SECTIONS = [
  { id: "agenda", label: "Agenda", href: "/agenda", Icon: CalendarIcon },
  {
    id: "clientes",
    label: "Clientes",
    href: "/agenda/clientes",
    Icon: UserIcon,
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
 * Bottom tab bar of the barber's app: the day, the clients (no-shows,
 * reminders, who booked), and everything else under Ajustes (which grows with
 * new settings instead of adding tabs).
 */
export function AgendaNav(props: { current: AgendaSection }) {
  return (
    <nav
      aria-label="Secciones de tu agenda"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto grid max-w-md grid-cols-3">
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
