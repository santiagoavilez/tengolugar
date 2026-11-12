import { ChatBubbleIcon } from "@radix-ui/react-icons";

import { barberWhatsappUrl } from "~/lib/public-booking-links";

/** Fixed to the bottom while scrolling: WhatsApp and the jump to the booking flow. */
export function BookingBar(props: { whatsapp: string | null }) {
  const chat = barberWhatsappUrl(props.whatsapp);
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background">
      <div className="mx-auto flex w-full max-w-md gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {chat && (
          <a
            href={chat}
            target="_blank"
            rel="noreferrer"
            aria-label="Escribir por WhatsApp"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#075E54] text-white"
          >
            <ChatBubbleIcon aria-hidden className="size-5" />
          </a>
        )}
        <a
          href="#reservar"
          className="flex h-12 flex-1 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground"
        >
          Elegir día y hora
        </a>
      </div>
    </div>
  );
}
