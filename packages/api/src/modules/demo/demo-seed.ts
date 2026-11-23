import { TZDate } from "@date-fns/tz";

import { DEMO_SLUG } from "@acme/db";

import { addDays, localDate, localMidnight } from "../../lib/calendar-day";

export const DEMO_TIMEZONE = "America/Argentina/Buenos_Aires";

const LOCATION = {
  name: "Estudio de estética Centro",
  address: "Av. Roca 1234, General Roca",
};

export const DEMO_SERVICES = [
  { name: "Perfilado de cejas", durationMin: 30, price: 10000 },
  { name: "Limpieza facial", durationMin: 45, price: 22000 },
  { name: "Lifting de pestañas", durationMin: 45, price: 20000 },
  { name: "Laminado de cejas", durationMin: 30, price: 15000 },
  { name: "Depilación de rostro", durationMin: 30, price: 8000 },
] as const;

/** Monday to Friday split shift, Saturday morning, Sunday closed. */
const WEEKLY = [
  ...[1, 2, 3, 4, 5].flatMap((dayOfWeek) => [
    { dayOfWeek, startMinute: 9 * 60, endMinute: 13 * 60 },
    { dayOfWeek, startMinute: 14 * 60, endMinute: 20 * 60 },
  ]),
  { dayOfWeek: 6, startMinute: 9 * 60, endMinute: 14 * 60 },
];

// Fake numbers (area code 11, 555 exchange): nobody real gets a message.
export const DEMO_WAITLIST_PHONES = ["5491155500190", "5491155500191"] as const;
const CLIENTS = [
  "Sofi Romero",
  "Caro Fernández",
  "Lucía Paz",
  "Vale Gil",
  "Mica Sosa",
  "Flor Medina",
  "Agus Ríos",
  "Juli Vera",
  "Santi Luna",
  "Meli Ortiz",
  "Cami Castro",
  "Belu Díaz",
].map((name, i) => ({
  name,
  phone: `54911555001${String(i).padStart(2, "0")}`,
}));

/** Phones used by the reset seed; these synthetic contacts remain visible in the demo. */
export const DEMO_SEED_PHONES = new Set([
  ...CLIENTS.map((client) => client.phone),
  ...DEMO_WAITLIST_PHONES,
]);

/** [start "HH:MM", service index] per weekday shape; none overlap. */
const WEEKDAY_SLOTS: [string, number][] = [
  ["09:00", 0],
  ["09:30", 1],
  ["10:30", 2],
  ["11:30", 0],
  ["14:00", 3],
  ["15:00", 1],
  ["16:30", 0],
  ["17:30", 2],
  ["19:00", 4],
];
const SATURDAY_SLOTS: [string, number][] = [
  ["09:00", 1],
  ["10:00", 0],
  ["10:30", 2],
  ["12:00", 0],
  ["13:00", 3],
];

export interface DemoSeed {
  account: {
    name: string;
    timezone: string;
    locationName: string;
    locationAddress: string;
    city: string;
    province: string;
  };
  professional: {
    slug: string;
    name: string;
    bio: string;
    minLeadMinutes: number;
  };
  services: (typeof DEMO_SERVICES)[number][];
  weekly: { dayOfWeek: number; startMinute: number; endMinute: number }[];
  exceptions: { startsAt: Date; endsAt: Date; kind: "day_off"; note: string }[];
  bookings: {
    kind: "appointment" | "block";
    serviceIndex: number | null;
    startsAt: Date;
    endsAt: Date;
    status: "confirmed" | "completed" | "no_show";
    clientName: string | null;
    clientPhone: string | null;
    note: string | null;
    attendanceMarkedAt: Date | null;
  }[];
  waitlist: {
    clientName: string;
    clientPhone: string;
    preferredDate: string | null;
    preferredBand: "morning" | "afternoon" | "any";
    expiresAt: Date;
  }[];
  notifications: {
    title: string;
    body: string;
    url: string;
    createdAt: Date;
  }[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const at = (date: string, hhmm: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const [h = 0, min = 0] = hhmm.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, h, min, 0, DEMO_TIMEZONE).getTime());
};
const weekday = (date: string) =>
  new TZDate(at(date, "12:00").getTime(), DEMO_TIMEZONE).getDay();
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const shortWhen = (date: string, hhmm: string) => {
  const [, m = 1, d = 1] = date.split("-").map(Number);
  return `${WEEKDAYS[weekday(date)]} ${d}/${m} ${hhmm}`;
};

/**
 * Everything the demo professional shows, relative to `now`: three weeks of history
 * (attended, a few no-shows), today and the next five days booked, a manual
 * block today, a day off next week, two clients waiting and recent notices.
 * Pure: the repository writes it, the tests check its invariants.
 */
export const buildDemoSeed = (now: Date): DemoSeed => {
  const today = localDate(now, DEMO_TIMEZONE);
  const bookings: DemoSeed["bookings"] = [];
  let client = 0;

  for (let offset = -21; offset <= 5; offset++) {
    const date = addDays(today, offset);
    const dow = weekday(date);
    if (dow === 0) continue;
    const slots = dow === 6 ? SATURDAY_SLOTS : WEEKDAY_SLOTS;
    // Thinner days further out, so the week view shows free time.
    const keep = offset > 2 ? slots.filter((_, i) => i % 2 === 0) : slots;
    keep.forEach(([hhmm, serviceIndex], i) => {
      const who = CLIENTS[client++ % CLIENTS.length];
      const service = DEMO_SERVICES[serviceIndex];
      if (!who || !service) return;
      const startsAt = at(date, hhmm);
      const endsAt = new Date(
        startsAt.getTime() + service.durationMin * 60_000,
      );
      const past = offset < 0;
      const noShow = past && (offset + i) % 7 === 0;
      bookings.push({
        kind: "appointment",
        serviceIndex,
        startsAt,
        endsAt,
        status: past ? (noShow ? "no_show" : "completed") : "confirmed",
        clientName: who.name,
        clientPhone: who.phone,
        note: null,
        attendanceMarkedAt: past ? endsAt : null,
      });
    });
  }

  // A manual block today, in a free gap of that day's shape.
  const blockStart = weekday(today) === 6 ? "11:20" : "12:15";
  if (weekday(today) !== 0)
    bookings.push({
      kind: "block",
      serviceIndex: null,
      startsAt: at(today, blockStart),
      endsAt: new Date(at(today, blockStart).getTime() + 30 * 60_000),
      status: "confirmed",
      clientName: null,
      clientPhone: null,
      note: "Trámite en el banco",
      attendanceMarkedAt: null,
    });

  const dayOff = addDays(today, 9);
  const tomorrow = addDays(today, 1);
  const upcoming = bookings.filter(
    (b) => b.kind === "appointment" && b.status === "confirmed",
  );

  return {
    account: {
      name: "Vicky Ferreyra",
      timezone: DEMO_TIMEZONE,
      locationName: LOCATION.name,
      locationAddress: LOCATION.address,
      city: "General Roca",
      province: "Río Negro",
    },
    professional: {
      slug: DEMO_SLUG,
      name: "Vicky Ferreyra",
      bio: "Cejas, pestañas y limpieza facial. Este es un estudio de demostración: reservá lo que quieras, nada es real.",
      minLeadMinutes: 30,
    },
    services: [...DEMO_SERVICES],
    weekly: WEEKLY,
    exceptions: [
      {
        startsAt: localMidnight(dayOff, DEMO_TIMEZONE),
        endsAt: localMidnight(addDays(dayOff, 1), DEMO_TIMEZONE),
        kind: "day_off",
        note: "Curso de lifting",
      },
    ],
    bookings,
    waitlist: [
      {
        clientName: "Pili Pérez",
        clientPhone: DEMO_WAITLIST_PHONES[0],
        preferredDate: tomorrow,
        preferredBand: "afternoon",
        expiresAt: localMidnight(addDays(tomorrow, 1), DEMO_TIMEZONE),
      },
      {
        clientName: "Rocío Torres",
        clientPhone: DEMO_WAITLIST_PHONES[1],
        preferredDate: null,
        preferredBand: "any",
        expiresAt: new Date(now.getTime() + 7 * 86_400_000),
      },
    ],
    notifications: upcoming.slice(0, 3).map((b, i) => {
      const date = localDate(b.startsAt, DEMO_TIMEZONE);
      const t = new TZDate(b.startsAt.getTime(), DEMO_TIMEZONE);
      const service =
        b.serviceIndex === null ? null : DEMO_SERVICES[b.serviceIndex];
      return {
        title: "Nuevo turno",
        body: `${b.clientName} · ${service?.name} · ${shortWhen(date, `${pad(t.getHours())}:${pad(t.getMinutes())}`)}`,
        url: `/agenda?fecha=${date}`,
        createdAt: new Date(now.getTime() - (i + 1) * 3_600_000),
      };
    }),
  };
};
