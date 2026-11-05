import Link from "next/link";

import { cn } from "@acme/ui";

const SECTIONS = [
  { id: "agenda", label: "Agenda", href: "/agenda" },
  { id: "servicios", label: "Servicios", href: "/agenda/servicios" },
  { id: "horarios", label: "Horarios", href: "/agenda/horarios" },
  { id: "perfil", label: "Perfil", href: "/agenda/perfil" },
] as const;

export type AgendaSection = (typeof SECTIONS)[number]["id"];

/** Tab-like links shared by every screen of the barber's agenda. */
export function AgendaNav(props: { current: AgendaSection }) {
  return (
    <nav aria-label="Secciones de tu agenda" className="overflow-x-auto">
      <ul className="inline-flex gap-1 rounded-lg bg-muted p-1">
        {SECTIONS.map((section) => {
          const active = section.id === props.current;
          return (
            <li key={section.id}>
              <Link
                href={section.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
