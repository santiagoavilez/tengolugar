/** Thrown when the engine receives input it cannot compute slots for. */
export class AvailabilityInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AvailabilityInputError";
  }
}
