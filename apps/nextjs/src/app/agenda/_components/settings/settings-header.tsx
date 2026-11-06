import Link from "next/link";
import { ChevronLeftIcon } from "@radix-ui/react-icons";

/** Title of a screen under Ajustes, with the way back to the list. */
export function SettingsHeader(props: { title: string }) {
  return (
    <div className="space-y-1">
      <Link
        href="/agenda/ajustes"
        className="-ml-1.5 inline-flex h-10 items-center gap-0.5 rounded-lg pr-2 font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeftIcon aria-hidden className="size-6" />
        Ajustes
      </Link>
      <h1 className="text-[1.75rem] font-extrabold">{props.title}</h1>
    </div>
  );
}
