"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import { Field } from "~/app/agenda/_components/onboarding/field";

export function PhoneCodeForm(props: {
  isPending: boolean;
  error?: string;
  onVerify: (code: string) => void;
  onResend: () => void;
  onChangePhone: () => void;
  submitLabel?: string;
  embedded?: boolean;
}) {
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);
  const verify = () => {
    if (!/^\d{6}$/.test(code)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    props.onVerify(code);
  };
  const Root = props.embedded ? "div" : "form";
  return (
    <Root
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        verify();
      }}
    >
      <p>Te mandamos un código por WhatsApp</p>
      <Field
        label="Código de WhatsApp"
        id="whatsapp-code"
        hint="Es válido durante 10 minutos."
      >
        <Input
          id="whatsapp-code"
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          onKeyDown={(event) => {
            if (props.embedded && event.key === "Enter") {
              event.preventDefault();
              verify();
            }
          }}
          className="h-12 text-base"
          value={code}
          disabled={props.isPending}
          aria-invalid={invalid || !!props.error}
          aria-describedby={
            invalid || props.error ? "whatsapp-code-error" : undefined
          }
          onChange={(event) => {
            setCode(event.target.value);
            setInvalid(false);
          }}
        />
      </Field>
      {(invalid || props.error) && (
        <p
          id="whatsapp-code-error"
          role="alert"
          className="text-sm text-destructive"
        >
          {invalid ? "Ingresá el código de 6 dígitos" : props.error}
        </p>
      )}
      <Button
        type={props.embedded ? "button" : "submit"}
        onClick={props.embedded ? verify : undefined}
        size="lg"
        className="h-14 w-full rounded-xl text-base font-bold"
        disabled={props.isPending}
      >
        {props.submitLabel ?? "Verificar y confirmar turno"}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-12"
        disabled={props.isPending}
        onClick={() => {
          setCode("");
          setInvalid(false);
          props.onResend();
        }}
      >
        Reenviar código
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="h-12"
        disabled={props.isPending}
        onClick={props.onChangePhone}
      >
        Cambiar WhatsApp
      </Button>
    </Root>
  );
}
