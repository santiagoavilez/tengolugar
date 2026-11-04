import type { AnyProfessionalInput, AnyProfessionalSlot } from "./types";
import { computeProfessionalSlots } from "./professional-slots";

/**
 * "Any barber" availability: union of every barber's slots, merged by start.
 *
 * Candidates for a start are ordered by `professionalId` (plain string
 * comparison), so the order is deterministic and independent of input order.
 * Phase 2 tries them in that order and moves to the next on a `23P01`.
 */
export const computeAnyProfessionalSlots = (
  inputs: AnyProfessionalInput[],
): AnyProfessionalSlot[] => {
  const byStart = new Map<number, AnyProfessionalSlot>();

  for (const { professionalId, price, availability } of inputs) {
    for (const slot of computeProfessionalSlots(availability)) {
      const key = slot.startsAt.getTime();
      const entry = byStart.get(key) ?? {
        startsAt: slot.startsAt,
        candidates: [],
      };
      entry.candidates.push({ professionalId, endsAt: slot.endsAt, price });
      byStart.set(key, entry);
    }
  }

  return [...byStart.values()]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((entry) => ({
      ...entry,
      candidates: entry.candidates.sort((a, b) =>
        a.professionalId < b.professionalId
          ? -1
          : a.professionalId > b.professionalId
            ? 1
            : 0,
      ),
    }));
};
