import Link from "next/link";
import { ChevronLeftIcon } from "@radix-ui/react-icons";

/** Title of a sub-screen, with the way back (to Ajustes unless told otherwise). */
export function SettingsHeader(props: {
  title: string;
  back?: { href: string; label: string };
}) {
  const back = props.back ?? { href: "/agenda/ajustes", label: "Ajustes" };
  return (
    <div className="space-y-1">
      <Link
        href={back.href}
        className="-ml-1.5 inline-flex h-10 items-center gap-0.5 rounded-lg pr-2 font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeftIcon aria-hidden className="size-6" />
        {back.label}
      </Link>
      <h1 className="text-[1.75rem] font-extrabold">{props.title}</h1>
    </div>
  );
}
