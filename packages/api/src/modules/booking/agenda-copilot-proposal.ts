import { TZDate } from "@date-fns/tz";

export interface ServiceWithUses {
  id: string;
  name: string;
  durationMin: number;
  price: number;
  uses: number;
}

interface ProposalArgs {
  clientName: string;
  date: string;
  time: string;
  serviceName?: string | null;
}

type ProposalResult =
  | { kind: "clarify"; question?: string }
  | {
      kind: "proposal";
      proposal: {
        clientName: string;
        startsAt: Date;
        endsAt: Date;
        timezone: string;
        serviceId: string;
        serviceName: string;
        durationMin: number;
        price: number;
        serviceDefaulted: boolean;
        historical: boolean;
      };
    };

const normalizeName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

// Words of a booking request the model can mistake for a missing client name.
const NOT_A_NAME = new Set(
  (
    "agenda agendar agendame agendale anota anotar anotame reserva reservar reservame " +
    "pone poner poneme turno cita cliente clienta " +
    "hoy manana pasado lunes martes miercoles jueves viernes sabado " +
    "tarde noche mediodia medianoche hora horas hs " +
    "a al el la las los de del en para por un una y"
  ).split(" "),
);

const wordsOf = (text: string): string[] =>
  normalizeName(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when the professional wrote this client name, not a model invention or another request word. */
export function isNameInPrompt(
  clientName: string,
  prompt: string,
  serviceNames: readonly string[],
) {
  const name = wordsOf(clientName);
  const written = wordsOf(prompt);
  if (!name.every((word) => written.includes(word))) return false;

  const candidates = name.filter(
    (word) => !NOT_A_NAME.has(word) && !/^\d/.test(word),
  );
  if (candidates.length === 0) return false;

  // "Domingo" or "Rosa" can be a person, a day or part of a service: "a Rosa" settles it.
  const ambiguous = new Set(["domingo", ...serviceNames.flatMap(wordsOf)]);
  if (!candidates.every((word) => ambiguous.has(word))) return true;
  const request = ` ${written.join(" ")} `;
  return ["a", "a la"].some((to) =>
    request.includes(` ${to} ${name.join(" ")} `),
  );
}

// Index = hour. Accents are already stripped by normalizeName.
const HOUR_WORDS = (
  "cero una dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince " +
  "dieciseis diecisiete dieciocho diecinueve veinte veintiuna veintidos veintitres"
).split(" ");

/** True when the professional wrote this hour, in 12- or 24-hour form, in digits or words. */
export function isTimeInPrompt(time: string, prompt: string) {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const text = normalizeName(prompt)
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, " ")
    // "el 8" is a day, not an hour.
    .replace(/\b(?:el|dia) \d{1,2}\b/g, " ");
  if (hour === 12 && /\bmedio ?dia\b/.test(text)) return true;
  if (hour === 0 && /\bmedia ?noche\b/.test(text)) return true;

  const written = new Set([
    ...(text.match(/\d+/g) ?? []).map(Number),
    ...wordsOf(text).map((word) => HOUR_WORDS.indexOf(word)),
  ]);
  // 20:45 is also "9 menos cuarto".
  const hours = minute > 30 ? [hour, (hour + 1) % 24] : [hour];
  return (
    written.has(hour * 100 + minute) ||
    hours.some((value) => written.has(value) || written.has(value % 12 || 12))
  );
}

function matchService(services: readonly ServiceWithUses[], query: string) {
  const wanted = normalizeName(query);
  if (!wanted) return undefined;
  const names = services.map((service) => ({
    service,
    name: normalizeName(service.name),
  }));
  const exact = names.filter(({ name }) => name === wanted);
  if (exact.length > 0) {
    return exact.length === 1 ? exact[0]?.service : undefined;
  }

  const partial = names.filter(
    ({ name }) => name && (name.includes(wanted) || wanted.includes(name)),
  );
  return partial.length === 1 ? partial[0]?.service : undefined;
}

function mostUsedService(services: readonly ServiceWithUses[]) {
  const [favorite, runnerUp] = [...services].sort((a, b) => b.uses - a.uses);
  if (favorite && (!runnerUp || favorite.uses > runnerUp.uses)) return favorite;
  return undefined;
}

export function buildProposal({
  args,
  services,
  timezone,
  now,
}: {
  args: ProposalArgs;
  services: readonly ServiceWithUses[];
  timezone: string;
  now: Date;
}): ProposalResult {
  if (services.length === 0) {
    return {
      kind: "clarify",
      question: "Primero creá un servicio para poder agendar.",
    };
  }

  const service =
    args.serviceName == null
      ? mostUsedService(services)
      : matchService(services, args.serviceName);
  if (!service) {
    return {
      kind: "clarify",
      question: `¿Cuál servicio? Tenés: ${services.map(({ name }) => name).join(", ")}`,
    };
  }

  const [year = 0, month = 1, day = 1] = args.date.split("-").map(Number);
  const [hour = 0, minute = 0] = args.time.split(":").map(Number);
  const startsAt = new Date(
    new TZDate(year, month - 1, day, hour, minute, 0, timezone).getTime(),
  );
  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);

  return {
    kind: "proposal",
    proposal: {
      clientName: args.clientName,
      startsAt,
      endsAt,
      timezone,
      serviceId: service.id,
      serviceName: service.name,
      durationMin: service.durationMin,
      price: service.price,
      serviceDefaulted: args.serviceName == null,
      historical: endsAt <= now,
    },
  };
}
