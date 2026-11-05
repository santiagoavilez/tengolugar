/** 45 -> "45 min", 60 -> "1 h", 90 -> "1 h 30 min". */
export const formatDuration = (minutes: number): string => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

const pesos = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

/** Prices are stored in whole pesos (no cents), so no scaling is needed. */
export const formatPrice = (price: number): string => pesos.format(price);
