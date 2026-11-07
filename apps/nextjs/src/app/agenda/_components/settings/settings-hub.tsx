import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@radix-ui/react-icons";

import { photoUrl } from "~/lib/cloudinary";
import { SETTINGS_GROUPS } from "./settings-sections";

const ROW =
  "flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** The Ajustes list: who you are on top, then the settings by group. */
export function SettingsHub(props: {
  name: string;
  publicLink: string;
  photoPublicId: string | null;
  cloudName?: string;
  /** The account actions (sign out), rendered last. */
  account: ReactNode;
}) {
  const initials = props.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-7">
      <Link
        href="/agenda/perfil"
        className={`${ROW} rounded-2xl border`}
        aria-label={`Perfil y link público: ${props.name}`}
      >
        {props.photoPublicId && props.cloudName ? (
          // eslint-disable-next-line @next/next/no-img-element -- Cloudinary-optimized URL
          <img
            src={photoUrl({
              cloudName: props.cloudName,
              publicId: props.photoPublicId,
              size: 160,
            })}
            alt=""
            className="size-14 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-bold"
          >
            {initials}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">{props.name}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {props.publicLink}
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden
          className="size-5 text-muted-foreground"
        />
      </Link>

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
