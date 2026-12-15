# Plans: Free, Básico and Pro with per-plan monthly caps

Objective: replace the single plan with Free / Básico / Pro, bound the WhatsApp cost per account, and turn trial expiry into a downgrade to Free instead of read-only. Branch: `feat/plans`. Delivery: ask-on-risk. Test runner: Vitest (`pnpm test`, `pnpm test:integration`).

## Specs

- **S1 — Plan catalog.** User: "un plan gratuito con reservas ilimitadas, luego uno basico de 10k con recodatorios limitados a 80 al mes y 80 consultas al copilot, y el pro a a 20k 200 recordatorios y 200 mensajes del copilot." Decision (L3): "dale, dejemos 80 y 200". One table in `@acme/db` is the single source:

  | | Free | Básico (ARS 10.000) | Pro (ARS 20.000) |
  |---|---|---|---|
  | Bookings | unlimited | unlimited | unlimited |
  | WhatsApp messages/month (booking codes, waitlist codes, reminders, cancellation notices) | 0 | 80 | 200 |
  | Copilot calls/month | 0 | 80 | 200 |
  | Gallery photos | 3 | 6 | 12 |
  | Deposits | no | no | yes |

  Months are UTC calendar months (the same as /admin). Push reminders cost nothing and stay on every plan.
- **S2 — Trial and expiry.** User (L2): "Prueba Pro -> free pero 30 dias es demasiado, dejalo en 14 dias". A new account gets a 14-day trial with Pro limits. When a trial ends, the account is on Free immediately (no grace). A paid account (`active`) keeps its plan through the existing 10 grace days and then falls to Free. Free is never read-only: panel, public booking, rescheduling and waitlist keep working. `suspended` still blocks as today. The paid plan (`basico` | `pro`) is stored on the account; Free is derived, never stored. Existing accounts migrate with plan `pro`.
- **S3 — One WhatsApp bucket.** Every WhatsApp send for an account (booking code, waitlist code, reminder, cancellation notice) counts against the plan's monthly messages. With the bucket empty (or on Free), the public booking and waitlist need no WhatsApp code, as on the demo account; reminders stay in the manual `wa.me` list; the cancellation notice is not sent. No booking is ever lost because of the bucket. The signup code is unchanged (it runs before an account exists, and the new account is a Pro trial).
- **S4 — Copilot per plan.** The copilot cap is the plan's copilot calls. Past it (or on Free) the request is refused before any model call with one message that names no number: «Llegaste al límite de consultas del asistente de tu plan este mes. Se renuevan el 1.° del mes que viene.»
- **S5 — Gallery and deposits per plan.** Adding a photo past the plan's limit is refused; existing photos are never deleted on a downgrade. Turning on deposits outside Pro is refused, and the public booking asks no deposit when the account is not on Pro (bookings never fail because of it).
- **S6 — Admin sets the plan.** /admin shows each account's effective plan and lets the owner set the paid plan (Básico or Pro) next to the existing access actions.
- **S7 — Copy and docs.** The landing shows the three plans and "14 días gratis"; the expired-access banner says the account is on Free instead of read-only; `docs/product/PRICING.md`, `docs/features/access.md` and the docs that cite the 200 caps match S1-S6.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S1, S2 | inline | done (unit + integration green) | daef31d (snapshot alone in 120add8) |
| T2 | S3 | inline | done (unit + integration green) | see git log `feat(whatsapp)` |
| T3 | S4, S5 | inline | done (unit + integration green) | see git log `feat(plans)` |
| T4 | S6 | inline | done (unit + integration green) | see git log `feat(admin)` |
| T5 | S7 | inline | done (full gate green, TEST_SHIFT_DAYS 1/365) | see git log `feat(landing)` |

Route evidence: units depend on T1 (the plan column and `planOf`), so no parallel writer reason holds.

## Log

- **L1 (2026-12-15, user):** "Definamos el pricing y los planes de pago. lee PRICING.md y dime que controles hay que aplicar, porque ahora esta el copilot, que es lo que vale plata aparte de whatsapp y la seña por cloudinary. Estaba pensando en tener un plan gratuito con reservas ilimitadas, luego uno basico de 10k con recodatorios limitados a 80 al mes y 80 consultas al copilot, y el pro a a 20k 200 recordatorios y 200 mensajes del copilot. El tema que tambien por cada reserva de la pagina publica se me cobra un mensaje de whatsapp hay que hacer la forma de que en el plan free la reserva no cueste dinero y se reserve por webhooks mediante verificacion inversa: que el usuario mande un mensaje pre armado al numero de tengolugar confirmando el turno. o la otra es sacarle la validacion de whatsapp en el tier free como lo tiene la cuenta demo."
- **L2 (2026-12-15, user):** "Prueba Pro -> free pero 30 dias es demasiado, dejalo en 14 dias". Defaults accepted with that answer: Free has 0 copilot calls and no WhatsApp code; deposits Pro only; existing accounts migrate to Pro.
- **L3 (2026-12-15, user):** "dale, dejemos 80 y 200, implementalo". Analysis: at US$ 0.0299 per message the uncapped booking code was the loss risk, so codes, reminders and notices share one bucket; reverse WhatsApp verification (inbound webhook) is deferred to its own slice.
- **L4 (2026-12-15):** T1 done. Assumption: a number that already had its trial now starts on Free (trial ending at signup) instead of `suspended`, since Free is a real plan. `isAccessExpired` renamed `isAccessBlocked` (only suspended blocks). Native review assessed high (item 2, access guard). User on the consent prompt: "saca el snapshor de la migracion de la revision asi es mas acotada al codigo escrito a mano" → snapshot commit moved before T1; review base is the snapshot commit.
- **L5 (2026-12-15):** T2 committed (4bc2a44, assess medium, under_budget, pending in slice). T3: `ctx.plan` added to `professionalProcedure`; `account.me` returns the effective `plan`. Known gap: on Free the copilot is still shown and answers with the cap message (0 calls); hiding it is a follow-up.
- **L6 (2026-12-15):** T4 committed (6b0c475). T5: landing shows Free/Básico/Pro from `PLAN_LIMITS` and `SITE.prices`, 14-day trial everywhere, FAQ and terms say lapsed access falls to Free; `docs/product/PRICING.md` rewritten. Slice T2-T5 assessed medium, under_budget after T4. Next: push and PR are the user's call.
- **L7 (2026-12-15, user):** "dale arregla el 1 al 6 en un commit y deja el 7 y 8 como esta". Codex adversarial review (gpt-6.2-astra, base main) found: (1) code-free waitlist join could replace another client's entry; (2) a code-free booking could later get the WhatsApp reminder with its private link; (3) requestCode answered success without sending; (4) the last code broke recovery of a committed booking; (5) onboarding said a reused number starts read-only; (6) deposit settings did not say deposits are paused outside Pro. All six fixed with tests. Accepted as is: (7) the bucket count is not serialized; (8) profile phone changes send paid codes on any plan.
- **L8 (2026-12-15, user):** "dale arregla R1-001/R3-001 y agrega el test de R3-003". Review of 4f6d6b8 approved with advisories. Fixed: the code-free waitlist join is now insert-only in one statement (no read-then-write race). Added the resend test. Accepted: R1-002 (membership probe) and R3-002 (any earlier proof of that phone in the account counts for the reminder).
- **L9 (2026-12-15, user):** "El asistente me gustaría ponerle 10 mensajes gratuitos al mes. O mejor 15? Para que me de feedback de evals y así ven algo novedoso y se enganchan a pasar a un plan de pago." then "Dale impentalo con 15". Free copilot cap 0 -> 15 (`PLAN_LIMITS.free.copilot`); landing Free line and FAQ say so.
