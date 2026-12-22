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
    "pone poner poneme turno turnos cita cliente clienta clientes hice hizo atendi " +
    "hoy manana pasado lunes martes miercoles jueves viernes sabado " +
    "tarde noche mediodia medianoche hora horas hs " +
    "a al el la las los de del en para por un una y"
  ).split(" "),
);

export const wordsOf = (text: string): string[] =>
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

// "Treinta y cinco" goes before "treinta" so the pattern below takes the longest match.
const MINUTE_WORDS: Record<string, number> = {
  cuarto: 15,
  media: 30,
  cinco: 5,
  diez: 10,
  quince: 15,
  veinticinco: 25,
  veinte: 20,
  "treinta y cinco": 35,
  treinta: 30,
  "cuarenta y cinco": 45,
  cuarenta: 40,
  "cincuenta y cinco": 55,
  cincuenta: 50,
};
const MINUTES = `\\d{1,2}(?!\\d)|(?:${Object.keys(MINUTE_WORDS).join("|")})\\b`;

// An hour with its own minutes, so the 15 of "10:15" is never read as another hour.
const WRITTEN_TIME = new RegExp(
  [
    "(?:\\b(?<before>a?las?|tipo|de|por|durante) )?",
    `\\b(?<hour>\\d{1,4}(?!\\d)|(?:${HOUR_WORDS.join("|")})\\b)`,
    `(?:(?<separator>[:.]| ?hs? ?| y )(?<past>${MINUTES})`,
    "| (?<spaced>(?:\\d{2}(?!\\d)|treinta\\b)(?! de| min))",
    `| menos (?<to>${MINUTES}))?`,
    " ?(?<unit>(?:hs?|horas|[ap]\\.?m)\\b)?",
  ].join(""),
  "g",
);

const minutesOf = (text = "0") => MINUTE_WORDS[text] ?? Number(text);

/**
 * True when the professional wrote this time, in 12- or 24-hour form, in digits or words.
 * A number is a time only as "a las 8", "tipo 8", "8:30" or "8 hs": "una limpieza",
 * "martes 8" and "de 2 horas" are not.
 */
export function isTimeInPrompt(time: string, prompt: string) {
  const text = normalizeName(prompt)
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, " ")
    .replace(/\s+/g, " ");
  if (time === "12:00" && /\bmedio ?dia\b/.test(text)) return true;
  if (time === "00:00" && /\bmedia ?noche\b/.test(text)) return true;

  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return [...text.matchAll(WRITTEN_TIME)].some(({ groups = {} }) => {
    const { before, separator, past, spaced, to, unit } = groups;
    const isTime =
      separator === ":" ||
      (before ? /^(?:a?las?|tipo)$/.test(before) : Boolean(unit ?? past));
    if (!isTime) return false;

    const word = HOUR_WORDS.indexOf(groups.hour ?? "");
    const digits = word >= 0 ? word : Number(groups.hour);
    // "2030" is 20:30.
    const compact = digits >= 100;
    const writtenHour = compact ? Math.floor(digits / 100) : digits;
    const offset =
      (compact ? digits % 100 : minutesOf(past ?? spaced)) - minutesOf(to);
    // Undo the minutes ("9 menos cuarto" is 20:45) and compare what is left with the hour.
    const base = (hour * 60 + minute - offset + 1440) % 1440;
    const baseHour = base / 60;
    return writtenHour === baseHour || writtenHour === (baseHour % 12 || 12);
  });
}

const MONTHS =
  "enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre";
const WEEKDAY =
  "\\b(?:lun(?:es)?|mar(?:tes)?|mie(?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|sab(?:ado)?|dom(?:ingo)?)\\b";
const NUMERIC_DATE = "\\b\\d{1,2}[/-]\\d{1,2}\\b";
// shortcut: a fixed list, so "Navidad" or a misspelled day is asked again.
const WRITTEN_DAY = new RegExp(
  [
    "\\b(?:hoy|ayer|anteayer|anoche|manana|pasado|semana|finde|feriado|proximo)\\b",
    WEEKDAY,
    NUMERIC_DATE,
    `\\b(?:el|dia) (?:\\d|(?:uno|primero|treinta|veinti\\w+|${HOUR_WORDS.join("|")})\\b)`,
    `\\b(?:de|\\d{1,2}) (?:${MONTHS})\\b`,
    "\\b(?:en|hace|dentro de) \\w+ dias?\\b",
  ].join("|"),
);

/** True when the request names a day. "A Domingo" is the client and "de la mañana" is a time. */
export function isDayInPrompt(prompt: string, clientName: string) {
  // Plain text, never a pattern built from the name: a long name could block the server.
  const client = wordsOf(clientName).join(" ");
  const text = normalizeName(prompt).replace(/[^\p{L}\p{N}/-]+/gu, " ");
  return WRITTEN_DAY.test(
    ` ${text} `
      .replace(` a ${client} `, " ")
      .replace(` a la ${client} `, " ")
      .replace(/\b(?:la|esta) manana\b/g, " "),
  );
}

// Day-log words that are never a client: days, time words and fillers.
export const NOT_A_CLIENT = new Set([
  ...NOT_A_NAME,
  ...HOUR_WORDS,
  ...Object.keys(MINUTE_WORDS).flatMap(wordsOf),
  ...(
    "ayer anteayer anoche domingo semana finde feriado proximo dia dias " +
    "enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre diciembre " +
    "lun mar mie jue vie sab dom h hs am pm m p min minutos con o e tambien despues luego mas " +
    "otro otra otros otras me nos le les que fue fueron hicimos atendio atendimos " +
    "registra registrar registrame registralo registralos"
  ).split(" "),
]);

/** True when every word of the request is a listed client, a service, a time, a day or a filler, so no client was dropped. */
export function isEveryClientListed(
  prompt: string,
  clientNames: readonly string[],
  serviceNames: readonly string[],
) {
  const clients = new Set(clientNames.flatMap(wordsOf));
  const services = new Set(serviceNames.flatMap(wordsOf));
  // "2 cortes" names the service "Corte"; a plural client name is still a leftover.
  const singular = (word: string) =>
    word.endsWith("es")
      ? [word.slice(0, -1), word.slice(0, -2)]
      : word.endsWith("s")
        ? [word.slice(0, -1)]
        : [];
  const isService = (word: string) =>
    services.has(word) || singular(word).some((form) => services.has(form));
  return wordsOf(prompt).every(
    (word) =>
      clients.has(word) ||
      isService(word) ||
      NOT_A_CLIENT.has(word) ||
      /^\d/.test(word),
  );
}

/** True when each client's time is written after that client and before the next one, so two times cannot be swapped. */
export function isEachTimeWithItsClient(
  prompt: string,
  entries: readonly { clientName: string; time: string }[],
) {
  const text = normalizeName(prompt);
  const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  const spans: { start: number; end: number }[] = [];
  let next = 0;
  // Clients are found in the order listed, so a repeated name takes its next mention.
  for (const { clientName } of entries) {
    const name = wordsOf(clientName);
    if (name.length === 0) return false;
    let at = next;
    while (
      at + name.length <= words.length &&
      !name.every((word, i) => words[at + i]?.[0] === word)
    )
      at++;
    const first = words[at];
    const last = words[at + name.length - 1];
    if (!first || !last) return false;
    spans.push({ start: first.index, end: last.index + last[0].length });
    next = at + name.length;
  }
  return entries.every(({ time }, i) =>
    isTimeInPrompt(
      time,
      text.slice(spans[i]?.end, spans[i + 1]?.start ?? text.length),
    ),
  );
}

const TIME_OF_DAY = /\b(?:la|esta) manana\b/g;
// "Pasado mañana" goes before "mañana" so the longest match wins.
const RELATIVE_DAY = "\\b(?:hoy|anteayer|ayer|anoche|pasado manana|manana)\\b";
const DAYS_FROM_TODAY: Record<string, number> = {
  hoy: 0,
  ayer: -1,
  anoche: -1,
  anteayer: -2,
  manana: 1,
  "pasado manana": 2,
};

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/**
 * True when the date is the one written: "hoy", "ayer" or "mañana" must match exactly,
 * no day means today, and another written day ("el lunes") is shown on the card to check.
 */
export function isDateAsWritten(
  prompt: string,
  date: string,
  today: string,
  clientNames: readonly string[],
) {
  const text = normalizeName(prompt).replace(TIME_OF_DAY, " ");
  const written = new Set(
    [...text.matchAll(new RegExp(RELATIVE_DAY, "g"))].map(([word]) =>
      addDays(today, DAYS_FROM_TODAY[word] ?? 0),
    ),
  );
  if (written.size > 0) return written.size === 1 && written.has(date);
  if (date === today) return true;
  return clientNames.every((name) => isDayInPrompt(prompt, name));
}

const RANGE = /\b(?:semana|mes|finde|proximos dias)\b/;
const DAY_IN_RANGE = new RegExp(
  `${WEEKDAY}|${NUMERIC_DATE}|\\b(?:el|dia) \\d{1,2}\\b`,
);
const NAMED_DAY = new RegExp(`${WEEKDAY}|${RELATIVE_DAY}`, "g");

/** True when a lookup names one day: "la semana que viene" or "el martes y el jueves" are several. */
export function isOneDayInPrompt(prompt: string) {
  const text = normalizeName(prompt).replace(TIME_OF_DAY, " ");
  if (new Set(text.match(NAMED_DAY)).size > 1) return false;
  if (RANGE.test(text) && !DAY_IN_RANGE.test(text)) return false;
  return isDayInPrompt(prompt, "");
}

// "Agenda" is also the schedule itself, so alone it counts only with a client or a time after it.
const BOOKING_REQUEST = new RegExp(
  [
    "\\b(?:(?:agend|anot|reserv)a|pone)(?:r|r?(?:me|le|les|lo|la|nos))\\b",
    "\\b(?:me|nos|les?) (?:(?:agend|anot|reserv)a|pone)s?\\b",
    "^\\W*(?:anota|reserva|pone)\\b",
    "^\\W*agenda (?:a (?!la )|.*\\ba las )",
  ].join("|"),
);

/** True when the professional asks to book, not to look at the schedule. */
export const isBookingRequest = (prompt: string) =>
  BOOKING_REQUEST.test(normalizeName(prompt));

/** True when the professional reports visits already done ("hice", "atendí", "registrá"). */
export const isDayLogRequest = (prompt: string) =>
  /\b(?:hice|hizo|hicimos|atendi|atendio|registra(?:r|me|lo|los)?)\b/.test(
    normalizeName(prompt),
  );

// "Cuento" and "programa" are left out: "te cuento", "programame un turno".
const OFF_TOPIC_REQUEST =
  /\b(?:codigo|code|react|javascript|typescript|python|java|html|css|sql|php|programacion|programar|componentes?|funcion|script|ensayo|poema|chistes?|cancion|traduci(?:r|me)?|redacta(?:me)?)\b/;

/**
 * True when the request is plainly not about the agenda (code, essays, jokes), so it is
 * turned down without paying for a model call. A booking or a day log always goes on.
 */
export const isOffTopicRequest = (prompt: string) =>
  !isBookingRequest(prompt) &&
  !isDayLogRequest(prompt) &&
  OFF_TOPIC_REQUEST.test(normalizeName(prompt));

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

const NO_SERVICES = {
  kind: "clarify",
  question: "Primero creá un servicio para poder agendar.",
} as const;

type DayLogResult =
  | typeof NO_SERVICES
  | {
      kind: "day_log";
      date: string;
      timezone: string;
      services: Omit<ServiceWithUses, "uses">[];
      /** `serviceId` is null when the professional has to pick it. */
      rows: { clientName: string; time: string; serviceId: string | null }[];
    };

/** The editable table of a day's done visits: each row's service as for one proposal, or left to pick. */
export function buildDayLog({
  date,
  entries,
  services,
  timezone,
}: {
  date: string;
  entries: readonly Omit<ProposalArgs, "date">[];
  services: readonly ServiceWithUses[];
  timezone: string;
}): DayLogResult {
  if (services.length === 0) return NO_SERVICES;
  const favorite = mostUsedService(services);
  return {
    kind: "day_log",
    date,
    timezone,
    services: services.map(({ id, name, durationMin, price }) => ({
      id,
      name,
      durationMin,
      price,
    })),
    rows: entries.map(({ clientName, time, serviceName }) => ({
      clientName,
      time,
      serviceId:
        (serviceName == null ? favorite : matchService(services, serviceName))
          ?.id ?? null,
    })),
  };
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
  if (services.length === 0) return NO_SERVICES;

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
