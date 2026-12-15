"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { BellIcon, CheckIcon } from "lucide-react";
import { useForm } from "react-hook-form";

import type { AppRouter } from "@acme/api";
import { JoinWaitlistSchema } from "@acme/db";
import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import { Field } from "~/app/agenda/_components/onboarding/field";
import {
  forgetPhoneProof,
  savedPhoneProof,
  savePhoneProof,
} from "~/lib/phone-proofs";
import { bookingDays } from "~/lib/public-booking-days";
import { browserPushEnv, browserSubscription, pushSupport } from "~/lib/push";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { PhoneCodeForm } from "./phone-code-form";

// Same rules as the server: the name and the WhatsApp (normalized on parse).
const ContactSchema = JoinWaitlistSchema.pick({
  clientName: true,
  clientPhone: true,
});
type ContactInput = typeof ContactSchema._input;
type ContactValues = typeof ContactSchema._output;

export type WaitlistBand = "morning" | "afternoon" | "any";
export interface WaitlistValues extends ContactValues {
  preferredDate: string | null;
  preferredBand: WaitlistBand;
  wantsPush: boolean;
}

const BANDS: { id: WaitlistBand; label: string }[] = [
  { id: "any", label: "Cualquier horario" },
  { id: "morning", label: "Mañana" },
  { id: "afternoon", label: "Tarde" },
];
const DAYS_SHOWN = 14;
// 16px text: smaller makes iOS Safari zoom in on focus.
const INPUT = "h-12 rounded-xl px-4 text-base";

/** The form: who, which day (or any) and which part of the day. */
export function WaitlistForm(props: {
  today: string;
  canPush: boolean;
  isPending: boolean;
  error?: string;
  onSubmit: (values: WaitlistValues) => void;
}) {
  const form = useForm<ContactInput, unknown, ContactValues>({
    resolver: zodResolver(ContactSchema),
    mode: "onTouched",
    defaultValues: { clientName: "", clientPhone: "" },
  });
  const { errors } = form.formState;
  const [date, setDate] = useState<string>("");
  const [band, setBand] = useState<WaitlistBand>("any");
  const [wantsPush, setWantsPush] = useState(true);
  const days = bookingDays(props.today, DAYS_SHOWN);

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit((values) =>
          props.onSubmit({
            ...values,
            preferredDate: date || null,
            preferredBand: band,
            wantsPush: props.canPush && wantsPush,
          }),
        )(event)
      }
      className="space-y-4"
    >
      <Field label="Tu nombre" id="waitName" error={errors.clientName?.message}>
        <Input
          id="waitName"
          className={INPUT}
          autoComplete="name"
          aria-invalid={!!errors.clientName}
          {...form.register("clientName")}
        />
      </Field>
      <Field
        label="Tu WhatsApp"
        id="waitPhone"
        hint="Sin 0 y sin 15, por ejemplo 2984 123456."
        error={errors.clientPhone?.message}
      >
        <Input
          id="waitPhone"
          className={INPUT}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          aria-invalid={!!errors.clientPhone}
          {...form.register("clientPhone")}
        />
      </Field>
      <Field label="¿Qué día?" id="waitDay">
        <select
          id="waitDay"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="h-12 w-full rounded-xl border bg-background px-4 text-base"
        >
          <option value="">Cualquier día (próximos 7 días)</option>
          {days.map((d) => (
            <option key={d.date} value={d.date}>
              {d.label === d.detail ? d.label : `${d.label} · ${d.detail}`}
            </option>
          ))}
        </select>
      </Field>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">¿En qué horario?</legend>
        <div className="grid grid-cols-3 gap-2">
          {BANDS.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={band === b.id}
              onClick={() => setBand(b.id)}
              className={cn(
                "h-12 rounded-xl border text-sm font-semibold transition-colors",
                band === b.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-secondary",
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      </fieldset>
      {props.canPush && (
        <label className="flex items-start gap-3 rounded-xl bg-secondary p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5"
            checked={wantsPush}
            onChange={(e) => setWantsPush(e.target.checked)}
          />
          <span>
            <span className="font-semibold">Avisame al celular</span>
            <span className="block text-muted-foreground">
              Te llega una notificación apenas se libera un turno.
            </span>
          </span>
        </label>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        className="h-14 w-full rounded-xl text-base font-bold"
        disabled={props.isPending}
      >
        {props.isPending ? "Anotando…" : "Anotarme"}
      </Button>
    </form>
  );
}

/**
 * "Avisame si se libera un turno": joins the barber's waitlist, with a push
 * device when this browser can receive one and the client wants it.
 */
export function WaitlistJoin(props: {
  slug: string;
  today: string;
  /** The barber needs a WhatsApp code: same proof as booking, kept per browser. */
  phoneCodeRequired?: boolean;
}) {
  const trpc = useTRPC();
  const publicKey = useQuery(trpc.bookingReminder.publicKey.queryOptions());
  const join = useMutation(trpc.waitlist.join.mutationOptions());
  const requestCode = useMutation(
    trpc.publicBooking.requestCode.mutationOptions(),
  );
  const verifyCode = useMutation(
    trpc.publicBooking.verifyCode.mutationOptions(),
  );
  // The values waiting for the WhatsApp code; null = show the form.
  const [codeFor, setCodeFor] = useState<WaitlistValues | null>(null);
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string>();
  const [joined, setJoined] = useState<{ withPush: boolean } | null>(null);

  useEffect(() => {
    // No Push API (old browsers, iPhone outside the installed app): no checkbox.
    if (!("PushManager" in window)) return;
    setSupported(pushSupport(browserPushEnv()) === "supported");
  }, []);
  const key = publicKey.data;
  const canPush = supported && !!key;

  // Busy flag and one Spanish error for every step (browser errors carry English).
  const run = async (step: () => Promise<void>) => {
    setIsWorking(true);
    setError(undefined);
    try {
      await step();
    } catch (e) {
      setError(
        isTRPCClientError(e)
          ? errorMessage(e)
          : "No pudimos anotarte. Probá de nuevo.",
      );
    } finally {
      setIsWorking(false);
    }
  };

  const askCode = async (values: WaitlistValues) => {
    const sent = await requestCode.mutateAsync({
      slug: props.slug,
      clientPhone: values.clientPhone,
    });
    // The plan's messages ran out since the page loaded: join without a code.
    if (!sent.codeRequired) {
      await submit(values, undefined, true);
      return;
    }
    setCodeFor(values);
  };

  /** `codeFree`: the server said no code is needed, so never ask for one again. */
  const submit = async (
    values: WaitlistValues,
    proofToken?: string,
    codeFree = false,
  ) => {
    const token = proofToken ?? savedPhoneProof(props.slug, values.clientPhone);
    if (props.phoneCodeRequired && !token && !codeFree) {
      await askCode(values);
      return;
    }
    let device: { endpoint: string; p256dh: string; auth: string } | undefined;
    if (values.wantsPush && key) {
      // The browser asks only now; a "no" still joins, without push.
      const permission = await Notification.requestPermission().catch(
        () => "denied" as const,
      );
      if (permission === "granted") {
        const sub = await browserSubscription(key);
        const json = sub.toJSON();
        device = {
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh ?? "",
          auth: json.keys?.auth ?? "",
        };
      }
    }
    try {
      await join.mutateAsync({
        slug: props.slug,
        clientName: values.clientName,
        clientPhone: values.clientPhone,
        preferredDate: values.preferredDate,
        preferredBand: values.preferredBand,
        device,
        proofToken: token,
      });
    } catch (e) {
      // A kept proof expired or was revoked: ask for a new code. A proof just
      // issued is never retried with another paid code; the error is shown.
      if (
        proofToken ||
        codeFree ||
        !isTRPCClientError<AppRouter>(e) ||
        e.data?.code !== "FORBIDDEN"
      )
        throw e;
      forgetPhoneProof(props.slug, values.clientPhone);
      await askCode(values);
      return;
    }
    setCodeFor(null);
    setJoined({ withPush: !!device });
  };

  const verify = async (values: WaitlistValues, code: string) => {
    const proof = await verifyCode.mutateAsync({
      slug: props.slug,
      clientPhone: values.clientPhone,
      code,
    });
    savePhoneProof({
      slug: props.slug,
      phone: values.clientPhone,
      token: proof.proofToken,
      expiresAt: proof.expiresAt.getTime(),
    });
    await submit(values, proof.proofToken);
  };

  return (
    <>
      <Button
        variant="outline"
        size="lg"
        className="h-14 w-full rounded-xl text-base font-bold"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        <BellIcon />
        Avisame si se libera un turno
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="space-y-1 pb-3 pr-11 pt-3">
            <SheetTitle>Lista de espera</SheetTitle>
            <SheetDescription>
              Si alguien cancela, te avisamos para que lo reserves.
            </SheetDescription>
          </div>
          {joined ? (
            <div className="space-y-4">
              <p className="flex items-center gap-2 rounded-xl bg-secondary p-3 text-sm font-semibold">
                <CheckIcon aria-hidden className="size-5 text-primary" />
                Listo, te anotamos.{" "}
                {joined.withPush
                  ? "Te llega una notificación si se libera un turno."
                  : "Si se libera un turno, el profesional te escribe por WhatsApp."}
              </p>
              <Button
                variant="ghost"
                className="h-12 w-full rounded-xl font-semibold"
                onClick={() => setOpen(false)}
              >
                Cerrar
              </Button>
            </div>
          ) : codeFor ? (
            <PhoneCodeForm
              isPending={isWorking}
              error={error}
              submitLabel="Verificar y anotarme"
              onVerify={(code) => void run(() => verify(codeFor, code))}
              onResend={() => void run(() => askCode(codeFor))}
              onChangePhone={() => {
                setError(undefined);
                setCodeFor(null);
              }}
            />
          ) : (
            <WaitlistForm
              today={props.today}
              canPush={canPush}
              isPending={isWorking}
              error={error}
              onSubmit={(values) => void run(() => submit(values))}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
