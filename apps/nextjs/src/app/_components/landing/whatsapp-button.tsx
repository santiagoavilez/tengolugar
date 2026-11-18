import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

import { SITE } from "~/lib/site";

export function WhatsAppButton({ floating = false }: { floating?: boolean }) {
  const message = `Hola, quiero saber más sobre ${SITE.name} para organizar mis turnos.`;

  return (
    <Button
      asChild
      size={floating ? "icon" : "lg"}
      variant={floating ? "default" : "outline"}
      className={cn(
        floating
          ? "fixed bottom-4 right-4 z-50 size-12 rounded-full shadow-lg"
          : "h-12 text-base",
      )}
    >
      <a
        href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Escribime por WhatsApp"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.5 3.5A11.9 11.9 0 0 0 12 0C5.4 0 0 5.4 0 12c0 2.1.5 4.1 1.6 6L0 24l6.2-1.6A12 12 0 0 0 12 24c6.6 0 12-5.4 12-12 0-3.2-1.2-6.2-3.5-8.5ZM12 22a10 10 0 0 1-5.1-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A10 10 0 1 1 12 22Zm5.5-7.5c-.3-.1-1.8-.9-2.1-1-.3-.1-.5-.1-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.2 8.2 0 0 1-4-3.5c-.3-.5.3-.5.9-1.7.1-.2 0-.4 0-.6L9 6.8c-.2-.5-.5-.4-.7-.4h-.6c-.2 0-.6.1-.9.4-.3.4-1.2 1.2-1.2 2.9s1.2 3.2 1.4 3.4c.1.2 2.4 3.6 5.8 5 2.2 1 3.1.9 4.2.8.7-.1 1.8-.7 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4l-1.2-1Z" />
        </svg>
        {!floating && "Escribime por WhatsApp"}
      </a>
    </Button>
  );
}
