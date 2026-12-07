# What evaluating an AI copilot's tools taught me

Material for a write-up or a LinkedIn post. Everything here was measured on this repository with synthetic data; the method is in [agenda copilot evals](agenda-copilot-evals.md) and the product direction in the [roadmap](agenda-copilot-roadmap.md). Model: `gpt-6-luna`, reasoning effort `none`. One run per prompt version unless stated, so these are observations, not guarantees.

## The setup in three lines

A professional types "agendame a Juan mañana a las 15" in their agenda. A small model picks one of two tools, `get_schedule` or `propose_appointment`. The server builds a draft, and nothing is saved until the professional presses **Confirmar**, which calls the same creation path as the manual form.

## Five findings

### 1. Writing the rule is not the same as the model following it

The system prompt already said "if the date is missing or a range, do not call a tool". The first live run scored **6/8**: asked "¿Tengo agenda?" and "¿Cómo tengo la semana que viene?", the model called the tool with a guessed date. Adding one sentence ("never guess or default a date", with the two failing shapes as examples) gave **8/8** on the same cases. Reading the prompt would not have shown it; only a test that runs the model did.

### 2. A strict tool schema pushes the model to invent values

`propose_appointment` requires client, date and time. Asked "Agendame a Juan" (no time), the model sometimes still called the tool and filled the missing field with an empty value, because the schema left no way to say "unknown". The first server version threw a validation error, so the professional would have seen a generic "no se pudo consultar el asistente" instead of a question. The first full run scored **11/14** because of exactly this.

### 3. Treat the model's output as untrusted input, and turn bad output into a question

The fix lives on the server, not in the prompt alone: invalid arguments (empty field, impossible time, an extra key such as an account id) become "¿Para quién y a qué hora? Por ejemplo: «Agendame a Juan mañana a las 15»" and nothing is read from the database. Deterministic tests pin each malformed case, and a malformed call with two tools or an unknown tool still fails loudly.

### 4. Measure the outcome and the model's compliance separately

After the fix, one case still "failed": the model called the tool, the professional received a question. The requirement is about the professional ("the copilot asks"), so the check now scores the **outcome**. To avoid hiding sloppy model behavior behind the safety net, each run also prints how many times the model followed the no-tool rule. The schedule cases keep the strict check, because there a call with an invented date would display wrong data with nobody noticing. The scoring change was made after seeing results, so it is documented as a decision and marked as not rerun yet.

### 5. The model changes between runs

Same prompt, same cases: **11/14**, then **12/14**, then **13/14** across three runs as fixes landed, and one case passed in one run and failed in the next. With a small model and no reasoning, expect variance; repeat runs before claiming a pass rate. A fourth run gave **14/14** with the outcome-based scoring; the strict check would have given 13/14 again.

## Design choices worth stating

- **The model only proposes.** It never writes. Confirmation is a separate action from the signed-in professional and reuses the existing booking mutation, so ownership, overlap and access checks are the ones already tested. No new write surface was added.
- **One test function, two layers.** The deterministic layer (fake model) and the live layer (real model) call the same production function; only the model is swapped. Neither needs a login or a database.
- **A fixed clock makes expectations exact.** "Hoy a las 20" at a fixed 22:00 produces a known instant and the draft is flagged as already past, which the confirmation card shows as "Registrar turno ya realizado".
- **Tenant scoping is mutation-checked.** The new query that counts a professional's most-used service was checked by deleting each scope filter and confirming a test turns red. One filter turned out to be redundant (a composite foreign key already implies it), so no mutation exists for it.

## Numbers (14-case suite, third run)

- 13 of 14 cases passed under the earlier strict scoring; the only failure was the benign one described in finding 4.
- Latency: 0.8 to 3.1 s per request.
- Prompt size: about 250 tokens with one tool, about 410 to 430 with two tools and the longer prompt. Total per case: 420 to 470 tokens.
- Cost is left out on purpose: it depends on the tariff in use.

## Limits

- Fourteen cases written by the author cover the failures anticipated, not how real users type.
- One model, one provider, no reasoning. A stronger model may need fewer prompt rules; that comparison is not done.
- The booking flow has been tested with synthetic data and unit tests, not yet by a professional on a real agenda.

## Draft post (Spanish)

**Probé un copilot con IA que agenda turnos. Lo que aprendí al medirlo:**

Armé un asistente para una agenda de turnos: el barbero escribe "agendame a Juan mañana a las 15" y aparece una tarjeta para confirmar. El modelo solo propone; guardar es un paso aparte.

Lo interesante no fue que funcionara, sino cómo falló cuando lo medí con tests que corren el modelo de verdad:

1️⃣ Escribir la regla en el prompt no alcanza. "Si falta la fecha, no llames a la herramienta" y aun así adivinaba. 6/8 → 8/8 con una oración y dos ejemplos.

2️⃣ Un schema estricto empuja al modelo a inventar. Si exigís hora y nombre, a veces los rellena con vacío en vez de preguntar.

3️⃣ La salida del modelo es input no confiable. Lo validé en el servidor y lo convertí en una pregunta al usuario, no en un error.

4️⃣ Medí dos cosas por separado: qué recibe el usuario y si el modelo siguió la regla. Así la red de seguridad no tapa el comportamiento del modelo.

5️⃣ Entre corridas cambia: 11/14, 12/14, 13/14. Una corrida no es una garantía.

Y lo más importante de diseño: la IA no escribe nada. Confirmar usa el mismo camino que el formulario manual, con los mismos controles de permisos y de superposición.

Todo medido con datos sintéticos. Falta probarlo con un barbero real.

#IA #LLM #Evals #DesarrolloDeSoftware
