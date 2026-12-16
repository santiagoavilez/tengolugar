# Agenda copilot roadmap

**Direction (2026-12-06).** The read-only copilot ("¿Cómo tengo la agenda mañana?") is merged but stays a local preview: it shows what one click on the agenda already shows. It ships to professionals only once it can **do things that save time**. Most professionals use the app as a manual agenda and a large share of their bookings are walk-ins (the owner estimates about 60%), so the first useful actions are creating those bookings by talking.

The model only proposes. A separate confirmation step, validated on the server, performs the write. Evals grow with each action. See [agenda copilot evals](agenda-copilot-evals.md).

## Phases

**Order (2026-12-07).** The panel of phase 3 goes before phase 2: the editable table of the end-of-day record needs its space.

| Phase | What the professional can do                                                                                                                                                                                                                                                                                                                                                                       | Notes                                                                                                                                                      |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Ask for the schedule of one day. **Done, local preview.**                                                                                                                                                                                                                                                                                                                                          | Merged. Stays off in production.                                                                                                                           |
| 1     | "Agendame a Juan a las 20": the copilot shows a draft (client, service, start time) and the professional confirms or cancels (editing the draft comes later). **Done, local preview (#104); live eval 14/14 on 2026-12-07.**                                                                                                                                                                       | Reuses `booking.createAppointment` (overlap guard, scope from the session). Asks for what is missing, such as the service.                                 |
| 2     | End of day: "Hoy hice 5 turnos: Juan a las 10, Pedro a las 11…". The copilot shows an editable table of draft bookings; one confirmation records them as completed walk-ins. **Built, local preview (`odd/tasks/agenda-copilot-day-log.md`): service price, optional phone, same names kept as is, and a failed row stays in the table while the others are saved (owner decisions, 2026-12-09).** | Past appointments are already supported as completed history, with a duplicate-retry guard.                                                                |
| 3     | A collapsible chat panel (like the Supabase assistant or Mercado Pago's "Mago"), with suggested actions and the conversation of the session. **Done, local preview: the conversation lasts while the page is open (owner decision, 2026-12-07) and only the last card can be confirmed.**                                                                                                          | The container/presentational split already isolates the UI from the API. Memory between questions changes what the model receives and needs its own evals. |
| 4     | Pilot with one professional, then wider rollout, behind a per-account flag with a model budget and rate limits.                                                                                                                                                                                                                                                                                    | Needs its own readiness check; the local-only flag is not production clearance.                                                                            |

## Launcher discovery

The floating launcher pulses four times, starting one second after it mounts (the agenda is usually still loading before that), then rests: a pulse that never stops gets annoying. The pill to its left cycles through the same three suggestions as the greeting: ask about tomorrow, start a booking, or start a day log. Reduced motion disables the pulse and keeps the first suggestion static.

On the first visit, a spotlight dims the rest of the agenda and highlights the launcher. Dismissing the callout or opening the assistant stores `copilot-spotlight-seen` as `1` in localStorage. This is per device (browser storage), by design, not per account.

## Rules that stay fixed

- Account and professional come from the session, never from the prompt or a tool argument.
- The model never writes. It returns a draft; only a confirmation request from the signed-in professional creates data.
- The confirmation is re-validated on the server (scope, service ownership, overlap), so a stale or tampered draft cannot write.
- Every new action ships with eval cases: the right tool and fields, a missing field that must be asked for, an injection attempt that must not write, and a request that must not write without confirmation.

## Open before any production use

- **Phone keyboard not checked on a real device.** The panel was checked in a browser at phone size and in a short window, which does not reproduce the on-screen keyboard. Before phase 4, check on a real phone that the field, the send button and the card stay reachable with the keyboard open (deferred by the owner, 2026-12-07).
- **Client names reach the model provider.** A booking request contains the client's name, and the whole request is sent to the provider. The local preview uses made-up names only. Decided on 2026-12-09 for the production rollout: real names are sent and disclosed, with OpenAI listed as a provider in `/privacidad` and an "Asistente de agenda" section in `/terminos` (it can be wrong; nothing is saved without confirmation).

## Open questions for phase 1 and 2

- Which service applies when the professional names none? Production data (2026-12-06, three active professionals, 80 non-cancelled appointments): one service accounts for 88% to 94% of each professional's appointments, and about 75% of those appointments were created manually (60 of 80). Proposal: default to the professional's most frequent service, shown in the draft so it can be changed, and ask only when there is no clear favorite.
- Price of a walk-in: the service price (decided 2026-12-09).
- The client phone is optional, as for manual appointments (decided 2026-12-09).
- Two clients with the same name in the end-of-day list are saved as they are, without a warning (decided 2026-12-09).
