import type { LucideIcon } from "lucide-react";

import { cn } from "@acme/ui";

import type { PhoneShot } from "./phone-frame";
import { PhoneFrame } from "./phone-frame";

export interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
  /** The demo screen that shows this feature, when there is one. */
  shot?: PhoneShot;
}

// One contrasting card per phone, in order.
const TONES = [
  "bg-primary text-primary-foreground",
  "bg-secondary",
  "bg-foreground text-background",
];

export function FeatureCards({ features }: { features: readonly Feature[] }) {
  const shown = features.filter((feature) => feature.shot);
  const rest = features.filter((feature) => !feature.shot);

  return (
    <section className="mx-auto max-w-5xl px-4 py-14">
      <p className="text-sm font-bold uppercase tracking-widest text-primary">
        Todo incluido
      </p>
      <h2 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">
        Todo lo que necesitás para tu silla
      </h2>
      <ul className="mt-8 grid gap-5 md:grid-cols-3">
        {shown.map(({ title, body, shot }, i) => (
          <li
            key={title}
            className={cn(
              "flex flex-col overflow-hidden rounded-sheet p-7 pb-0",
              TONES[i % TONES.length],
            )}
          >
            <h3 className="text-xl font-bold">{title}</h3>
            <p className="mt-2 text-sm opacity-80">{body}</p>
            {shot && (
              <PhoneFrame shot={shot} className="mx-auto -mb-36 mt-8 w-56" />
            )}
          </li>
        ))}
      </ul>
      <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {rest.map(({ icon: Icon, title, body }) => (
          <li key={title} className="rounded-sheet border p-7">
            <Icon aria-hidden className="size-5 text-primary" />
            <h3 className="mt-3 text-lg font-bold">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
