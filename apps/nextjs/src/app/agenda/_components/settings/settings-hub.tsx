import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";

import { SETTINGS_GROUPS } from "./settings-sections";

const ROW =
  "flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** Operating settings by group, followed by account actions. */
export function SettingsHub(props: {
  /** The account actions (sign out), rendered last. */
  account: ReactNode;
}) {
  return (
    <div className="space-y-7">
      {SETTINGS_GROUPS.map((group) => (
        <section
          key={group.title}
          aria-label={group.title}
          className="space-y-2"
        >
          <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {group.title}
          </h2>
          <ul className="divide-y overflow-hidden rounded-2xl border">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={ROW}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{item.label}</span>
                    <span className="block text-sm text-muted-foreground">
                      {item.detail}
                    </span>
                  </span>
                  <ChevronRightIcon
                    aria-hidden
                    className="size-5 text-muted-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section aria-label="Cuenta" className="space-y-2">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Cuenta
        </h2>
        <div className="overflow-hidden rounded-2xl border">
          {props.account}
        </div>
      </section>
    </div>
  );
}
