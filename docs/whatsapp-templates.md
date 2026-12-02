# WhatsApp templates

## Booking cancellation

Submit this template in the WhatsApp Business Account that owns the configured sending number. Meta must approve it before the API can send it.

| Field      | Value                        |
| ---------- | ---------------------------- |
| Name       | `booking_cancelled`          |
| Category   | Utility (`UTILITY`)          |
| Language   | Spanish (Argentina), `es_AR` |
| Parameters | Positional                   |

### Body

```text
Te avisamos que se canceló tu turno con {{1}} del {{2}} a las {{3}}.
Motivo: {{4}}
Si necesitás otro horario para tu turno, podés elegirlo desde el botón.
```

| Parameter | Value                                              | Example           |
| --------- | -------------------------------------------------- | ----------------- |
| `{{1}}`   | Professional or business name                      | Estudio Centro    |
| `{{2}}`   | Date in the account's timezone (DD/MM/YYYY)        | 05/11/2026        |
| `{{3}}`   | Time in the account's timezone (HH:MM, 24-hour)    | 22:15             |
| `{{4}}`   | Single-line reason, or `No informado` when omitted | Cambio de horario |

### Button

- Type: dynamic website URL, index `0`.
- Label: **Volver a reservar**.
- URL: `https://tengolugar.com/{{1}}`.
- Example URL: `https://tengolugar.com/estudio-centro`. At send time, pass only the public slug (`estudio-centro`), not the full URL or a private booking token.

### Rendered example

> Te avisamos que se canceló tu turno con Estudio Centro del 05/11/2026 a las 22:15.  
> Motivo: Cambio de horario  
> Si necesitás otro horario para tu turno, podés elegirlo desde el botón.
>
> **Volver a reservar**

Reference: [Meta's message template fields](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/).
