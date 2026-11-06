import Link from "next/link";
import {
  CalendarIcon,
  ClockIcon,
  PersonIcon,
  ScissorsIcon,
} from "@radix-ui/react-icons";

import { cn } from "@acme/ui";

const SECTIONS = [
  { id: "agenda", label: "Agenda", href: "/agenda", Icon: CalendarIcon },
  {
    id: "servicios",
    label: "Servicios",
    href: "/agenda/servicios",
    Icon: ScissorsIcon,
  },
  {
    id: "horarios",
    label: "Horarios",
    href: "/agenda/horarios",
    Icon: ClockIcon,
  },
  { id: "perfil", label: "Perfil", href: "/agenda/perfil", Icon: PersonIcon },
] as const;

export type AgendaSection = (typeof SECTIONS)[number]["id"];

/** Bottom tab bar shared by every screen of the barber's agenda. */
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
