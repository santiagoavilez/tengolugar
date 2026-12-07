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
